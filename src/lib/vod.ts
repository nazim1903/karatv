import { useQuery } from "@tanstack/react-query";
import { hashId, loadM3u, type M3uItem } from "./m3u";
import type { Account } from "./xtream";

/**
 * Films and series from the provider (the same Xtream login as live TV).
 *
 * The lists are big (12,000 films, 3,000 series), so they load one category at a time, and the
 * full lists only when searching. Where you stopped is in src/lib/history.ts.
 */

export type VodKind = "films" | "series";

export type Category = { id: string; name: string };

export type FilmItem = {
  kind: "film";
  id: string; // stream id
  name: string;
  poster: string | null;
  rating: number | null;
  year: number | null;
  ext: string;
  added: number;
  categoryId: string;
};

export type SeriesItem = {
  kind: "series";
  id: string; // series id
  name: string;
  poster: string | null;
  rating: number | null;
  year: number | null;
  plot: string;
  genre: string;
  added: number;
  categoryId: string;
};

export type FilmInfo = {
  name: string;
  poster: string | null;
  backdrop: string | null;
  plot: string;
  genre: string;
  cast: string;
  director: string;
  year: number | null;
  durationMin: number | null;
  rating: number | null;
  ext: string;
  tmdb: string | null;
  otherName: string; // the original title ("Last Meal" for "Son Yemek"), when given
};

export type Episode = {
  id: string;
  season: number;
  number: number;
  title: string;
  plot: string;
  durationMin: number | null;
  still: string | null;
  ext: string;
};

/** An episode's own name ("Pilot"), without the "Show S01 E01 -" the provider often puts in front. */
export const episodeName = (e: Pick<Episode, "title" | "number">) =>
  e.title.replace(/^.*?S\d+\s*E\d+\s*[-–:]?\s*/i, "") || `Episode ${e.number}`;

export type SeriesInfo = {
  name: string;
  poster: string | null;
  backdrop: string | null;
  plot: string;
  genre: string;
  cast: string;
  year: number | null;
  rating: number | null;
  tmdb: string | null;
  seasons: number[];
  episodes: Episode[];
};

function api(a: Account, action: string, extra: Record<string, string> = {}) {
  const q = new URLSearchParams({ username: a.username, password: a.password, action, ...extra });
  return `${a.base}/player_api.php?${q.toString()}`;
}

async function getJson<T>(url: string, timeoutMs = 60_000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`The provider answered ${res.status}.`);
  return (await res.json()) as T;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const img = (v: unknown) => {
  const s = Array.isArray(v) ? str(v[0]) : str(v);
  return /^https?:\/\//.test(s) ? s : null;
};
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
/** "Alone (2020)" or a "2020-05-01" release date -> 2020 */
function yearOf(name: string, date?: unknown): number | null {
  const m = /\((\d{4})\)\s*$/.exec(name) ?? /^(\d{4})/.exec(str(date));
  const y = m ? Number(m[1]) : NaN;
  return y > 1900 && y < 2100 ? y : null;
}
/** The provider writes 0 or "" when it doesn't know the TMDB number. */
const tmdbOf = (v: unknown) => (/^[1-9]\d*$/.test(str(v)) ? str(v) : null);
/** "Alone (2020)" -> "Alone" (the year shows separately) */
export const cleanTitle = (name: string) => name.replace(/\s*\(\d{4}\)\s*$/, "").trim();

// --- plain M3U playlists: the same lists, made from the entries of the file -------------------

const m3uItems = async (a: Account, kind: VodKind) =>
  (await loadM3u(a.m3u as string)).items.filter((i) => i.kind === (kind === "films" ? "film" : "episode"));
const showId = (i: M3uItem) => String(hashId(`${i.group}|${i.show?.toLowerCase()}`));

async function m3uTitles(a: Account, kind: VodKind, group?: string): Promise<(FilmItem | SeriesItem)[]> {
  const items = (await m3uItems(a, kind)).filter((i) => group === undefined || i.group === group);
  const base = (i: M3uItem) => ({ poster: i.logo, rating: null, added: 0, categoryId: i.group });
  if (kind === "films") return items.map((i) => ({ ...base(i), kind: "film", id: String(i.id), name: i.name, year: yearOf(i.name), ext: i.ext }));
  const shows = new Map<string, SeriesItem>();
  for (const i of items) {
    const id = showId(i);
    if (!shows.has(id)) shows.set(id, { ...base(i), kind: "series", id, name: i.show ?? i.name, year: yearOf(i.show ?? ""), plot: "", genre: "" });
  }
  return [...shows.values()];
}

export async function categories(a: Account, kind: VodKind): Promise<Category[]> {
  if (a.m3u) return [...new Set((await m3uItems(a, kind)).map((i) => i.group))].map((g) => ({ id: g, name: g }));
  const list = await getJson<{ category_id: string; category_name: string }[]>(
    api(a, kind === "films" ? "get_vod_categories" : "get_series_categories"),
  );
  return list.map((c) => ({ id: String(c.category_id), name: c.category_name }));
}

function toFilm(v: Record<string, unknown>): FilmItem {
  const name = str(v["name"]);
  return {
    kind: "film",
    id: str(v["stream_id"]),
    name,
    poster: img(v["stream_icon"]),
    rating: num(v["rating"]),
    year: yearOf(name),
    ext: str(v["container_extension"]) || "mp4",
    added: Number(v["added"]) || 0,
    categoryId: str(v["category_id"]),
  };
}

function toSeries(v: Record<string, unknown>): SeriesItem {
  const name = str(v["name"]);
  return {
    kind: "series",
    id: str(v["series_id"]),
    name,
    poster: img(v["cover"]),
    rating: num(v["rating"]),
    year: yearOf(name, v["releaseDate"] ?? v["release_date"]),
    plot: str(v["plot"]),
    genre: str(v["genre"]),
    added: Number(v["last_modified"]) || 0,
    categoryId: str(v["category_id"]),
  };
}

/** One category, newest first. */
export async function titlesIn(a: Account, kind: VodKind, categoryId: string): Promise<(FilmItem | SeriesItem)[]> {
  if (a.m3u) return m3uTitles(a, kind, categoryId);
  const list = await getJson<Record<string, unknown>[]>(
    api(a, kind === "films" ? "get_vod_streams" : "get_series", { category_id: categoryId }),
  );
  return (Array.isArray(list) ? list : [])
    .map((v) => (kind === "films" ? toFilm(v) : toSeries(v)))
    .filter((t) => t.id && t.name)
    .sort((x, y) => y.added - x.added);
}

/** Everything (for search): several MB, so only fetched when searching. */
export async function allTitles(a: Account, kind: VodKind): Promise<(FilmItem | SeriesItem)[]> {
  if (a.m3u) return m3uTitles(a, kind);
  const list = await getJson<Record<string, unknown>[]>(api(a, kind === "films" ? "get_vod_streams" : "get_series"), 120_000);
  return (Array.isArray(list) ? list : []).map((v) => (kind === "films" ? toFilm(v) : toSeries(v))).filter((t) => t.id && t.name);
}

export async function filmInfo(a: Account, id: string): Promise<FilmInfo> {
  if (a.m3u) {
    const f = (await m3uItems(a, "films")).find((i) => String(i.id) === id);
    if (!f) throw new Error("This film is no longer in the playlist.");
    return {
      name: f.name, poster: f.logo, backdrop: null, plot: "", genre: "", cast: "", director: "", year: yearOf(f.name),
      durationMin: null, rating: null, ext: f.ext, tmdb: null, otherName: "",
    };
  }
  const d = await getJson<{ info?: Record<string, unknown>; movie_data?: Record<string, unknown> }>(api(a, "get_vod_info", { vod_id: id }));
  const i = d.info ?? {};
  const m = d.movie_data ?? {};
  const name = str(m["name"]) || str(i["name"]);
  const secs = Number(i["duration_secs"]);
  return {
    name,
    poster: img(i["movie_image"]) ?? img(i["cover_big"]),
    backdrop: img(i["backdrop_path"]),
    plot: str(i["plot"]) || str(i["description"]),
    genre: str(i["genre"]),
    cast: str(i["cast"]) || str(i["actors"]),
    director: str(i["director"]),
    year: yearOf(name, i["releasedate"] ?? i["release_date"]),
    durationMin: Number.isFinite(secs) && secs > 0 ? Math.round(secs / 60) : null,
    rating: num(i["rating"]),
    ext: str(m["container_extension"]) || "mp4",
    tmdb: tmdbOf(i["tmdb_id"]),
    otherName: str(i["o_name"]),
  };
}

export async function seriesInfo(a: Account, id: string): Promise<SeriesInfo> {
  if (a.m3u) {
    const eps = (await m3uItems(a, "series")).filter((i) => showId(i) === id);
    const one = eps[0];
    if (!one) throw new Error("This series is no longer in the playlist.");
    const episodes = eps
      .map((i): Episode => ({
        id: String(i.id), season: i.season ?? 1, number: i.episode ?? 0, title: i.name, plot: "", durationMin: null, still: null, ext: i.ext,
      }))
      .sort((x, y) => x.season - y.season || x.number - y.number);
    return {
      name: one.show ?? one.name, poster: one.logo, backdrop: null, plot: "", genre: "", cast: "", year: yearOf(one.show ?? ""),
      rating: null, tmdb: null, seasons: [...new Set(episodes.map((e) => e.season))], episodes,
    };
  }
  const d = await getJson<{ info?: Record<string, unknown>; episodes?: Record<string, unknown[]> | unknown[][] }>(
    api(a, "get_series_info", { series_id: id }),
  );
  const i = d.info ?? {};
  const groups = Array.isArray(d.episodes) ? d.episodes : Object.values(d.episodes ?? {});
  const episodes: Episode[] = groups
    .flat()
    .map((e) => {
      const ep = e as Record<string, unknown>;
      const info = (ep["info"] ?? {}) as Record<string, unknown>;
      const secs = Number(info["duration_secs"]);
      return {
        id: str(ep["id"]),
        season: Number(ep["season"]) || 1,
        number: Number(ep["episode_num"]) || 0,
        title: str(ep["title"]),
        plot: str(info["plot"]),
        durationMin: Number.isFinite(secs) && secs > 0 ? Math.round(secs / 60) : null,
        still: img(info["movie_image"]),
        ext: str(ep["container_extension"]) || "mp4",
      };
    })
    .filter((e) => e.id)
    .sort((x, y) => x.season - y.season || x.number - y.number);
  const name = str(i["name"]);
  return {
    name,
    poster: img(i["cover"]),
    backdrop: img(i["backdrop_path"]),
    plot: str(i["plot"]),
    genre: str(i["genre"]),
    cast: str(i["cast"]),
    year: yearOf(name, i["releaseDate"] ?? i["release_date"]),
    rating: num(i["rating"]),
    tmdb: tmdbOf(i["tmdb"]) ?? tmdbOf(i["tmdb_id"]),
    seasons: [...new Set(episodes.map((e) => e.season))],
    episodes,
  };
}

/** The address of a film or episode; null until it is known (a plain playlist has to be read first). */
export function useVodUrl(a: Account | null, kind: "film" | "episode", id: string, ext: string): { src: string | null; missing: boolean } {
  const q = useQuery({
    queryKey: ["m3u-address", a?.m3u, id],
    enabled: !!a?.m3u,
    queryFn: async () => (await loadM3u(a?.m3u as string)).items.find((i) => String(i.id) === id)?.url ?? null,
    staleTime: HOUR,
  });
  if (!a) return { src: null, missing: false };
  if (a.m3u) return { src: q.data ?? null, missing: q.isError || q.data === null };
  return { src: vodUrl(a, kind, id, ext), missing: false };
}

function vodUrl(a: Account, kind: "film" | "episode", id: string, ext: string) {
  const u = encodeURIComponent(a.username);
  const p = encodeURIComponent(a.password);
  return `${a.base}/${kind === "film" ? "movie" : "series"}/${u}/${p}/${id}.${ext}`;
}

// --- hooks -------------------------------------------------------------------------------

const HOUR = 60 * 60_000;

export function useCategories(a: Account | null, kind: VodKind) {
  return useQuery({
    queryKey: ["vod-categories", kind, a?.base],
    enabled: a !== null,
    queryFn: () => categories(a as Account, kind),
    staleTime: 6 * HOUR,
    gcTime: Infinity,
  });
}

export function useTitlesIn(a: Account | null, kind: VodKind, categoryId: string | null) {
  return useQuery({
    queryKey: ["vod-titles", kind, categoryId],
    enabled: a !== null && categoryId !== null,
    queryFn: () => titlesIn(a as Account, kind, categoryId as string),
    staleTime: HOUR,
    gcTime: 30 * 60_000,
  });
}

export function useAllTitles(a: Account | null, kind: VodKind, enabled: boolean) {
  return useQuery({
    queryKey: ["vod-all", kind],
    enabled: a !== null && enabled,
    queryFn: () => allTitles(a as Account, kind),
    staleTime: 6 * HOUR,
    gcTime: Infinity,
  });
}

export function useFilmInfo(a: Account | null, id: string | null) {
  return useQuery({ queryKey: ["film-info", id], enabled: a !== null && id !== null, queryFn: () => filmInfo(a as Account, id as string), staleTime: 6 * HOUR });
}

export function useSeriesInfo(a: Account | null, id: string | null) {
  return useQuery({ queryKey: ["series-info", id], enabled: a !== null && id !== null, queryFn: () => seriesInfo(a as Account, id as string), staleTime: HOUR });
}

export function fmtDuration(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  return h ? `${h}:${mm}:${String(sec).padStart(2, "0")}` : `${mm}:${String(sec).padStart(2, "0")}`;
}
