import { useQuery } from "@tanstack/react-query";

/**
 * Stremio's free catalog (Cinemeta): new and popular films and series, genre lists, search,
 * and the details of one title (story, cast, seasons and episodes). Everything is by IMDb number,
 * which is also what add-ons use to find sources.
 */

export type CatType = "movie" | "series";

export type CatItem = {
  imdb: string;
  type: CatType;
  name: string;
  poster: string | null;
  background: string | null;
  year?: number;
  plot?: string;
  genres?: string[];
  rating?: string;
};

export type CatEpisode = { season: number; episode: number; title: string; plot: string; still: string | null; aired: number | null };

export type CatMeta = CatItem & { cast: string[]; director: string[]; runtime?: string; episodes: CatEpisode[]; seasons: number[] };

const BASE = "https://v3-cinemeta.strem.io";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`The catalog answered ${res.status}.`);
  return (await res.json()) as T;
}

type Raw = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : "");
const yearOf = (r: Raw) => Number(/\d{4}/.exec(s(r["releaseInfo"]) || s(r["year"]))?.[0]) || undefined;

function toItem(r: Raw, type: CatType): CatItem {
  const year = yearOf(r);
  const genres = Array.isArray(r["genres"]) ? (r["genres"] as string[]) : Array.isArray(r["genre"]) ? (r["genre"] as string[]) : undefined;
  return {
    imdb: s(r["imdb_id"]) || s(r["id"]),
    type,
    name: s(r["name"]),
    poster: s(r["poster"]) || null,
    background: s(r["background"]) || null,
    ...(year ? { year } : {}),
    ...(s(r["description"]) ? { plot: s(r["description"]) } : {}),
    ...(genres ? { genres } : {}),
    ...(s(r["imdbRating"]) ? { rating: s(r["imdbRating"]) } : {}),
  };
}

/** A list: "top" (popular), "year" (new; genre = a year) or "imdbRating" (featured), optionally one genre. */
export async function catalog(type: CatType, id: "top" | "year" | "imdbRating", genre?: string): Promise<CatItem[]> {
  const extra = genre ? `/genre=${encodeURIComponent(genre)}` : "";
  const r = await getJson<{ metas?: Raw[] }>(`${BASE}/catalog/${type}/${id}${extra}.json`);
  return (r.metas ?? []).map((m) => toItem(m, type)).filter((m) => m.imdb.startsWith("tt") && m.name);
}

export async function searchCatalog(q: string): Promise<CatItem[]> {
  const [films, series] = await Promise.all(
    (["movie", "series"] as const).map((t) =>
      getJson<{ metas?: Raw[] }>(`${BASE}/catalog/${t}/top/search=${encodeURIComponent(q)}.json`)
        .then((r) => (r.metas ?? []).map((m) => toItem(m, t)))
        .catch(() => [] as CatItem[]),
    ),
  );
  // films and series mixed, best matches of each first
  const out: CatItem[] = [];
  for (let i = 0; i < Math.max(films?.length ?? 0, series?.length ?? 0); i++) {
    const f = films?.[i], sr = series?.[i];
    if (f) out.push(f);
    if (sr) out.push(sr);
  }
  return out.filter((m) => m.imdb.startsWith("tt") && m.name);
}

export async function catalogMeta(type: CatType, imdb: string): Promise<CatMeta> {
  const r = await getJson<{ meta?: Raw }>(`${BASE}/meta/${type}/${imdb}.json`);
  const m = r.meta ?? {};
  const videos = Array.isArray(m["videos"]) ? (m["videos"] as Raw[]) : [];
  const now = Date.now();
  const episodes: CatEpisode[] = videos
    .map((v) => {
      const aired = Date.parse(s(v["released"]) || s(v["firstAired"]));
      return {
        season: Number(v["season"]) || 0,
        episode: Number(v["episode"] ?? v["number"]) || 0,
        title: s(v["name"]) || s(v["title"]),
        plot: s(v["overview"]) || s(v["description"]),
        still: s(v["thumbnail"]) || null,
        aired: Number.isFinite(aired) ? aired : null,
      };
    })
    // season 0 is extras; leave out episodes that haven't aired yet
    .filter((e) => e.season > 0 && e.episode > 0 && (e.aired === null || e.aired <= now))
    .sort((a, b) => a.season - b.season || a.episode - b.episode);
  const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
  return {
    ...toItem(m, type),
    cast: list(m["cast"]).slice(0, 8),
    director: list(m["director"]),
    ...(s(m["runtime"]) ? { runtime: s(m["runtime"]) } : {}),
    episodes,
    seasons: [...new Set(episodes.map((e) => e.season))],
  };
}

const HOUR = 60 * 60_000;

export function useCatalog(type: CatType, id: "top" | "year" | "imdbRating", genre?: string, enabled = true) {
  return useQuery({ queryKey: ["catalog", type, id, genre], enabled, queryFn: () => catalog(type, id, genre), staleTime: 6 * HOUR, gcTime: Infinity });
}

export function useCatalogSearch(q: string) {
  const term = q.trim();
  return useQuery({ queryKey: ["catalog-search", term.toLowerCase()], enabled: term.length >= 2, queryFn: () => searchCatalog(term), staleTime: HOUR });
}

export function useCatalogMeta(type: CatType, imdb: string) {
  return useQuery({ queryKey: ["catalog-meta", type, imdb], queryFn: () => catalogMeta(type, imdb), staleTime: 6 * HOUR });
}
