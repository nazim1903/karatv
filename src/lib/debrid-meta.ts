import { useQuery } from "@tanstack/react-query";

/**
 * Debrid items are only file names ("The.Movie.2023.1080p.WEB-DL.x264-GRP"). To show them like
 * a streaming app, the name is read into title / year / season, and the poster, backdrop and
 * story come from Stremio's free catalog (Cinemeta). Lookups are remembered on the device.
 */

export type Parsed = { title: string; year?: number; kind: "movie" | "series"; season?: number; episode?: number };

export type Look = { name: string; poster: string | null; background: string | null; plot: string; year?: number; imdb?: string; genres?: string[] };

const CINEMETA = "https://v3-cinemeta.strem.io";
const CACHE = "sofatv-debrid-meta-v1";

/** "The.Movie.2023.1080p.WEB-DL" -> { title: "The Movie", year: 2023, kind: "movie" } */
export function parseName(raw: string): Parsed {
  let s = raw.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/^\s*(\[[^\]]*\]|\([^)]*\))\s*/g, "");
  s = s.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim();
  const ep = /\bS(\d{1,2})\s?E(\d{1,3})\b/i.exec(s) ?? /\b(\d{1,2})x(\d{2,3})\b/.exec(s);
  const seasonOnly = /\b(?:S(\d{1,2})|Season\s?(\d{1,2}))\b/i.exec(s);
  const complete = /\b(complete|series|mini ?series)\b/i.exec(s);
  const year = /\b(19[2-9]\d|20[0-4]\d)\b/.exec(s);
  const cuts = [ep?.index, seasonOnly?.index, year?.index, /\b(2160p|1080p|720p|480p|4k|uhd|web|webrip|web-dl|bluray|brrip|hdrip|dvdrip|hdtv|x264|x265|hevc|h264|h265|multi|dual)\b/i.exec(s)?.index].filter(
    (i): i is number => i !== undefined && i > 0,
  );
  const title = (cuts.length ? s.slice(0, Math.min(...cuts)) : s).replace(/[-([\s]+$/, "").trim() || s;
  const series = !!ep || !!seasonOnly || !!complete;
  return {
    title,
    kind: series ? "series" : "movie",
    ...(year ? { year: Number(year[1]) } : {}),
    ...(ep ? { season: Number(ep[1]), episode: Number(ep[2]) } : seasonOnly ? { season: Number(seasonOnly[1] ?? seasonOnly[2]) } : {}),
  };
}

function readCache(): Record<string, Look | null> {
  try {
    return JSON.parse(localStorage.getItem(CACHE) ?? "{}") as Record<string, Look | null>;
  } catch {
    return {};
  }
}

function writeCache(key: string, v: Look | null) {
  try {
    const all = readCache();
    all[key] = v;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete all[k];
    localStorage.setItem(CACHE, JSON.stringify(all));
  } catch {
    /* not kept */
  }
}

type Meta = { id: string; name: string; releaseInfo?: string; poster?: string; background?: string; description?: string; genres?: string[] };

export async function lookUp(p: Parsed): Promise<Look | null> {
  const key = `${p.kind}|${p.title.toLowerCase()}|${p.year ?? ""}`;
  const cached = readCache();
  if (key in cached) return cached[key] ?? null;
  const get = async <T,>(u: string) => (await fetch(u, { signal: AbortSignal.timeout(15_000) })).json() as Promise<T>;
  const r = await get<{ metas?: Meta[] }>(`${CINEMETA}/catalog/${p.kind}/top/search=${encodeURIComponent(p.title)}.json`).catch(() => null);
  if (!r) return null; // offline: try again next time
  const metas = r.metas ?? [];
  const yearOf = (m: Meta) => Number(/\d{4}/.exec(m.releaseInfo ?? "")?.[0]) || undefined;
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const pick =
    metas.find((m) => norm(m.name) === norm(p.title) && (!p.year || Math.abs((yearOf(m) ?? 0) - p.year) <= 1)) ??
    metas.find((m) => p.year && Math.abs((yearOf(m) ?? 0) - p.year) <= 1) ??
    metas.find((m) => norm(m.name) === norm(p.title)) ??
    (p.year ? undefined : metas[0]);
  let look: Look | null = null;
  if (pick) {
    const full = await get<{ meta?: Meta }>(`${CINEMETA}/meta/${p.kind}/${pick.id}.json`).catch(() => ({ meta: undefined }));
    const m = { ...pick, ...(full.meta ?? {}) };
    const y = yearOf(m);
    look = { name: m.name, poster: m.poster ?? null, background: m.background ?? null, plot: m.description ?? "", imdb: m.id, ...(y ? { year: y } : {}), ...(m.genres ? { genres: m.genres } : {}) };
  }
  writeCache(key, look);
  return look;
}

export function useLook(p: Parsed | null) {
  return useQuery({
    queryKey: ["debrid-look", p?.kind, p?.title, p?.year],
    enabled: p !== null,
    queryFn: () => lookUp(p as Parsed),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
