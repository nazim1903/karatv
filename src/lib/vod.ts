import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Account } from "./xtream";
import type { SubRef } from "./subtitles";

/**
 * Films and series from the provider (the same Xtream login as live TV).
 *
 * The lists are big (12,000 films, 3,000 series), so they load one category at a time, and the
 * full lists only when searching. Where you stopped in a film or episode is kept on the device.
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

export async function categories(a: Account, kind: VodKind): Promise<Category[]> {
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
  const list = await getJson<Record<string, unknown>[]>(api(a, kind === "films" ? "get_vod_streams" : "get_series"), 120_000);
  return (Array.isArray(list) ? list : []).map((v) => (kind === "films" ? toFilm(v) : toSeries(v))).filter((t) => t.id && t.name);
}

export async function filmInfo(a: Account, id: string): Promise<FilmInfo> {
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

export function vodUrl(a: Account, kind: "film" | "episode", id: string, ext: string) {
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

// --- where you stopped -------------------------------------------------------------------

/** One film or episode you started: key "f-<id>" or "e-<id>". */
export type Watched = {
  key: string;
  pos: number; // seconds
  dur: number; // seconds
  at: number; // when last watched
  title: string; // "Alone" or "Show · S1 E3"
  poster: string | null;
  ext: string;
  seriesId?: string;
  url?: string; // debrid / add-on link (provider titles build theirs from the login)
  adult?: boolean; // from an 18+ add-on: never kept in the history
  subs?: SubRef; // how to find its subtitles again
  same?: string; // the title itself ("tt123" / "tt123:1:2"): one entry per title, whatever the source
};

/** "tt…" for a film, "tt…:season:episode" for an episode. */
export const titleIdentity = (imdb: string, type: "movie" | "series", season?: number, episode?: number) =>
  type === "series" ? `${imdb}:${season ?? 1}:${episode ?? 1}` : imdb;

/** The same title watched from another source (for carrying on where you were). */
export function otherSource(key: string, same: string): Watched | null {
  return Object.values(readAll()).filter((w) => w.same === same && w.key !== key).sort((x, y) => y.at - x.at)[0] ?? null;
}

/** Newest entry of each title (entries saved before titles were tagged count by their own key). */
function onePerTitle(list: Watched[]): Watched[] {
  const seen = new Set<string>();
  return list
    .sort((x, y) => y.at - x.at)
    .filter((w) => {
      const id = w.same ?? w.key;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
}

/** What the player needs to carry on with a title from the history. */
export function resumeSearch(w: Watched) {
  return {
    ext: w.ext,
    title: w.title,
    ...(w.poster ? { poster: w.poster } : {}),
    ...(w.seriesId ? { series: w.seriesId } : {}),
    ...(w.url ? { url: w.url } : {}),
    ...(w.subs ? { subs: w.subs } : {}),
  };
}

const PROGRESS_KEY = "sofatv-progress";
const KEEP = 60;

function readAll(): Record<string, Watched> {
  try {
    return (JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "{}") as Record<string, Watched>) ?? {};
  } catch {
    return {};
  }
}

export function getWatched(key: string): Watched | null {
  return readAll()[key] ?? null;
}

/** Saved while playing; finished titles (last 3 minutes) are dropped from "continue watching". */
export function saveWatched(w: Watched): void {
  const all = readAll();
  // 18+ titles never go into the watch history
  const finished = w.dur > 0 && w.pos > w.dur - 180;
  if (w.adult || finished) delete all[w.key];
  else if (w.pos >= 30) all[w.key] = w;
  // one entry per title: this one replaces the same film from other sources (finished: all go)
  if (w.same && !w.adult && (finished || w.pos >= 30))
    for (const k of Object.keys(all)) if (k !== w.key && all[k]?.same === w.same) delete all[k];
  const kept = onePerTitle(Object.values(all)).slice(0, KEEP);
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(Object.fromEntries(kept.map((k) => [k.key, k]))));
  } catch {
    /* not kept */
  }
  window.dispatchEvent(new Event("sofatv-progress"));
}

export function useContinueWatching(): Watched[] {
  const [list, setList] = useState<Watched[]>([]);
  useEffect(() => {
    // (18+ entries saved before this rule are skipped too)
    const read = () => setList(onePerTitle(Object.values(readAll()).filter((w) => !w.adult)));
    read();
    window.addEventListener("sofatv-progress", read);
    return () => window.removeEventListener("sofatv-progress", read);
  }, []);
  return list;
}

export function fmtDuration(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  return h ? `${h}:${mm}:${String(sec).padStart(2, "0")}` : `${mm}:${String(sec).padStart(2, "0")}`;
}

/** Forget where you stopped: the titles whose key matches (one, or a whole group). */
export function removeWatched(match: (key: string) => boolean): void {
  const all = readAll();
  for (const k of Object.keys(all)) if (match(k)) delete all[k];
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch {
    /* not kept */
  }
  window.dispatchEvent(new Event("sofatv-progress"));
}
