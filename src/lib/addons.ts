import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/**
 * Stremio add-ons: web addresses that answer "which sources are there for this film / episode".
 * Which add-ons to use is up to the user (pasted in Settings, kept on this device).
 *
 * Add-ons know titles by IMDb number; the provider gives TMDB numbers, so titles are matched
 * through Stremio's free catalog (Cinemeta): search by name, then confirm by TMDB number/year.
 */

/** What an add-on answers for: which kinds (movie, series…) and which ids ("tt…" = IMDb; adult add-ons use their own). */
export type AddonPart = { types: string[]; idPrefixes?: string[] };

/** One list an add-on offers ("Popular", "New"…); `search` when it can be searched. */
export type AddonCatalog = { type: string; id: string; name: string; search: boolean; searchOnly: boolean };

export type Addon = {
  url: string;
  name: string;
  /** kinds it gives sources for (kept for add-ons saved before catalogs existed) */
  types: string[];
  stream?: AddonPart | null;
  meta?: AddonPart | null;
  catalogs?: AddonCatalog[];
  /** 18+: hidden everywhere while "Show adult content" is off */
  adult?: boolean;
};

/**
 * Built-in torrent finder for normal films and series, used when a debrid account is set: it
 * lists the torrents and the debrid service plays them. Only the IMDb number is sent to it,
 * never the debrid token.
 */
export const BUILTIN_TORRENTS: Addon = {
  url: "https://torrentio.strem.fun",
  name: "Debrid search",
  types: ["movie", "series"],
  stream: { types: ["movie", "series"], idPrefixes: ["tt"] },
};

/** Your add-ons plus the built-in finder (unless you added Torrentio yourself). */
export function withBuiltin(addons: Addon[], debrid: boolean): Addon[] {
  if (!debrid || addons.some((a) => /torrentio/i.test(a.url))) return addons;
  return [BUILTIN_TORRENTS, ...addons];
}

/** Browsers can't play most HEVC / Dolby Vision / remux files: put the easy ones first. */
export function browserFriendlyFirst(list: Source[]): Source[] {
  const hard = (s: Source) => (/hevc|x265|h\.?265|\bDV\b|dolby.?vision|remux|\b10.?bit/i.test(`${s.name} ${s.title} ${s.fileName ?? ""}`) ? 1 : 0);
  return list.map((s, i) => ({ s, i, h: hard(s) })).sort((a, b) => a.h - b.h || a.i - b.i).map((x) => x.s);
}

// add-ons saved before catalogs existed only had `types` (they all gave sources)
const streamPart = (a: Addon): AddonPart | null => (a.stream === undefined ? { types: a.types } : a.stream);
const fits = (part: AddonPart | null | undefined, type: string, id: string) =>
  !!part && (!part.types.length || part.types.includes(type)) && (!part.idPrefixes?.length || part.idPrefixes.some((p) => id.startsWith(p)));
/** 18+ add-ons are only asked about their own titles, never about normal (IMDb "tt…") films and series. */
export const givesStream = (a: Addon, type: string, id: string) => !(a.adult && id.startsWith("tt")) && fits(streamPart(a), type, id);
export const givesMeta = (a: Addon, type: string, id: string) => fits(a.meta, type, id);

/** One source an add-on offers: a direct link, or a torrent to play through debrid. */
export type Source = {
  addon: string;
  name: string; // "Torrentio\n4k" etc.
  title: string; // the add-on's description lines (file, size, seeds…)
  url?: string;
  infoHash?: string;
  fileIdx?: number;
  fileName?: string;
  adult?: boolean; // from an 18+ add-on
};

const KEY = "sofatv-addons";
const CINEMETA = "https://v3-cinemeta.strem.io";

/** "stremio://host/abc/manifest.json" or ".../manifest.json" -> "https://host/abc" */
export function addonBase(url: string): string {
  return url.trim().replace(/^stremio:\/\//i, "https://").replace(/\/manifest\.json(\?.*)?$/i, "").replace(/\/+$/, "");
}

/**
 * Whatever was pasted -> the manifest address. Handles "stremio://…", links with the real one
 * inside ("web.stremio.com/#/addons?addon=https%3A%2F%2F…manifest.json"), and stray spaces.
 */
function manifestUrl(pasted: string): string {
  let u = pasted.trim().replace(/\s+/g, "");
  const inner = /(?:https?|stremio)(?::|%3A)(?:\/\/|%2F%2F)[^\s"'&#]*?manifest\.json/i.exec(u.slice(1));
  if (inner && !/^(?:https?|stremio):\/\/[^?#]*manifest\.json/i.test(u)) u = decodeURIComponent(inner[0]);
  u = u.replace(/^stremio:\/\//i, "https://");
  // an add-on's settings page ("…/configure") sits next to its manifest
  if (!/manifest\.json/i.test(u)) u = `${u.replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/\/configure$/i, "")}/manifest.json`;
  return u.replace(/(manifest\.json)[?#].*$/i, "$1");
}

/** "https://host/eyJrZXki…/manifest.json" -> "host/…/manifest.json" (add-on links can carry keys). */
const shown = (u: string) => {
  try {
    const x = new URL(u);
    return `${x.host}${x.pathname.split("/").length > 2 ? "/…" : ""}/manifest.json`;
  } catch {
    return "that address";
  }
};

export function savedAddons(): Addon[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Addon[];
    return Array.isArray(v) ? v.filter((a) => a && typeof a.url === "string") : [];
  } catch {
    return [];
  }
}

export function saveAddons(list: Addon[]): void {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event("sofatv-addons"));
}

export function useAddons(): Addon[] {
  const [v, setV] = useState<Addon[]>([]);
  useEffect(() => {
    const read = () => setV(savedAddons());
    read();
    window.addEventListener("sofatv-addons", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("sofatv-addons", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return v;
}

async function getJson<T>(url: string, timeoutMs = 20_000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`It answered ${res.status}.`);
  return (await res.json()) as T;
}

type Manifest = {
  name?: string;
  types?: string[];
  idPrefixes?: string[];
  resources?: (string | { name: string; types?: string[]; idPrefixes?: string[] })[];
  catalogs?: { type: string; id: string; name?: string; extra?: { name: string; isRequired?: boolean }[]; extraSupported?: string[]; extraRequired?: string[] }[];
  behaviorHints?: { adult?: boolean };
};

/** Reads the add-on's manifest: its sources, its own lists, and whether it says it's 18+. */
export async function checkAddon(url: string): Promise<Addon> {
  const at = manifestUrl(url);
  if (!/^https?:\/\/[^/]+/i.test(at)) throw new Error("That doesn't look like an add-on link.");
  const base = addonBase(at);
  let m: Manifest;
  try {
    m = await getJson<Manifest>(at);
  } catch (e) {
    const why = e instanceof Error && /answered 404/.test(e.message) ? "nothing there (404)" : e instanceof Error && /answered/.test(e.message) ? e.message.replace("It answered", "the site answered").replace(/\.$/, "") : "the site didn't answer";
    throw new Error(`${why} at ${shown(at)}. Use the add-on's own install link: on its page press Install → “Copy link”.`);
  }
  if (!m || typeof m !== "object" || (!m.resources && !m.catalogs)) throw new Error(`${shown(at)} isn't an add-on description. Use the add-on's install link (“Copy link”).`);
  const part = (name: string): AddonPart | null => {
    for (const r of m.resources ?? []) {
      if (typeof r === "string" ? r !== name : r.name !== name) continue;
      const types = typeof r === "string" ? (m.types ?? []) : (r.types ?? m.types ?? []);
      const idPrefixes = typeof r === "string" ? m.idPrefixes : (r.idPrefixes ?? m.idPrefixes);
      return { types, ...(idPrefixes?.length ? { idPrefixes } : {}) };
    }
    return null;
  };
  const catalogs: AddonCatalog[] = (m.catalogs ?? []).map((c) => {
    const extras = c.extra ?? [];
    const search = extras.some((e) => e.name === "search") || (c.extraSupported ?? []).includes("search");
    const searchOnly = extras.some((e) => e.name === "search" && e.isRequired) || (c.extraRequired ?? []).includes("search");
    // lists that need another choice first (a genre…) can't be shown as a plain row
    const needsOther = extras.some((e) => e.isRequired && e.name !== "search") || (c.extraRequired ?? []).some((e) => e !== "search");
    return needsOther ? null : { type: c.type, id: c.id, name: c.name ?? c.id, search, searchOnly };
  }).filter((c): c is AddonCatalog => c !== null);
  const stream = part("stream");
  if (!stream && !catalogs.length) throw new Error(`“${m.name ?? "This add-on"}” has no lists and no sources.`);
  return { url: base, name: m.name ?? new URL(base).host, types: stream?.types ?? [], stream, meta: part("meta"), catalogs, adult: m.behaviorHints?.adult === true };
}

// --- 18+ ----------------------------------------------------------------------------------

const ADULT_KEY = "sofatv-adult";
export const savedShowAdult = () => typeof localStorage !== "undefined" && localStorage.getItem(ADULT_KEY) === "on";
export function saveShowAdult(on: boolean) {
  localStorage.setItem(ADULT_KEY, on ? "on" : "off");
  window.dispatchEvent(new Event("sofatv-addons"));
}

/** The add-ons to use right now: 18+ ones only while "Show adult content" is on. */
export function useVisibleAddons(): { addons: Addon[]; showAdult: boolean } {
  const all = useAddons();
  const [showAdult, setShowAdult] = useState(false);
  useEffect(() => {
    const read = () => setShowAdult(savedShowAdult());
    read();
    window.addEventListener("sofatv-addons", read);
    return () => window.removeEventListener("sofatv-addons", read);
  }, []);
  return { addons: showAdult ? all : all.filter((a) => !a.adult), showAdult };
}

// --- an add-on's own lists and titles -------------------------------------------------------

/** One title in an add-on's list (its id is the add-on's own, not always IMDb). */
export type AddonItem = { addon: string; adult: boolean; id: string; type: string; name: string; poster: string | null; background: string | null; plot: string; year?: number };

/** A title's parts: episodes / scenes for series-like titles, nothing for a single video. */
export type AddonVideo = { id: string; title: string; season?: number; episode?: number; still: string | null };
export type AddonMeta = AddonItem & { videos: AddonVideo[]; genres: string[] };

const str = (v: unknown) => (typeof v === "string" ? v : "");
function toAddonItem(a: Addon, r: Record<string, unknown>, fallbackType: string): AddonItem {
  const year = Number(/\d{4}/.exec(str(r["releaseInfo"]) || str(r["year"]) || str(r["released"]))?.[0]) || undefined;
  return {
    addon: a.url,
    adult: !!a.adult,
    id: str(r["id"]),
    type: str(r["type"]) || fallbackType,
    name: str(r["name"]),
    poster: str(r["poster"]) || null,
    background: str(r["background"]) || null,
    plot: str(r["description"]),
    ...(year ? { year } : {}),
  };
}

export async function addonCatalog(a: Addon, c: AddonCatalog, search?: string): Promise<AddonItem[]> {
  const extra = search ? `/search=${encodeURIComponent(search)}` : "";
  const r = await getJson<{ metas?: Record<string, unknown>[] }>(`${a.url}/catalog/${c.type}/${encodeURIComponent(c.id)}${extra}.json`, 25_000);
  return (r.metas ?? []).map((m) => toAddonItem(a, m, c.type)).filter((m) => m.id && m.name);
}

export async function addonMeta(a: Addon, type: string, id: string): Promise<AddonMeta> {
  const r = await getJson<{ meta?: Record<string, unknown> }>(`${a.url}/meta/${type}/${encodeURIComponent(id)}.json`, 25_000);
  const m = r.meta ?? {};
  const videos = (Array.isArray(m["videos"]) ? (m["videos"] as Record<string, unknown>[]) : [])
    .map((v) => ({
      id: str(v["id"]),
      title: str(v["title"]) || str(v["name"]),
      ...(Number(v["season"]) ? { season: Number(v["season"]) } : {}),
      ...(Number(v["episode"] ?? v["number"]) ? { episode: Number(v["episode"] ?? v["number"]) } : {}),
      still: str(v["thumbnail"]) || null,
    }))
    .filter((v) => v.id);
  return { ...toAddonItem(a, { ...m, id: str(m["id"]) || id }, type), videos, genres: Array.isArray(m["genres"]) ? (m["genres"] as string[]) : [] };
}

export function useAddonCatalog(a: Addon, c: AddonCatalog) {
  return useQuery({ queryKey: ["addon-catalog", a.url, c.type, c.id], queryFn: () => addonCatalog(a, c), staleTime: 30 * 60_000, enabled: !c.searchOnly });
}

/** Search every visible add-on list that can be searched. */
export function useAddonSearch(addons: Addon[], q: string) {
  const term = q.trim();
  const lists = addons.flatMap((a) => (a.catalogs ?? []).filter((c) => c.search).map((c) => ({ a, c })));
  return useQuery({
    queryKey: ["addon-search", lists.map((l) => `${l.a.url}|${l.c.id}|${l.c.type}`).join(","), term.toLowerCase()],
    enabled: term.length >= 2 && lists.length > 0,
    queryFn: async () => (await Promise.all(lists.map((l) => addonCatalog(l.a, l.c, term).catch(() => [])))).flat(),
    staleTime: 10 * 60_000,
  });
}

/** What to look up: a film, or one episode of a series. */
export type TitleRef = { type: "movie" | "series"; name: string; year?: number; tmdb?: string; season?: number; episode?: number };

type Meta = { id: string; name: string; releaseInfo?: string; moviedb_id?: number };

/** The IMDb number for a provider title, or null when Cinemeta doesn't know it. */
export async function findImdb(t: Pick<TitleRef, "type" | "name" | "year" | "tmdb">, otherName?: string): Promise<string | null> {
  const names = [...new Set([t.name, otherName].filter((n): n is string => !!n && n.trim().length > 0))];
  const found: Meta[] = [];
  for (const n of names) {
    const r = await getJson<{ metas?: Meta[] }>(`${CINEMETA}/catalog/${t.type}/top/search=${encodeURIComponent(n)}.json`).catch(() => ({ metas: [] }));
    for (const m of r.metas ?? []) if (m.id.startsWith("tt") && !found.some((f) => f.id === m.id)) found.push(m);
  }
  if (!found.length) return null;
  const yearOf = (m: Meta) => Number(/\d{4}/.exec(m.releaseInfo ?? "")?.[0]) || null;
  const close = t.year ? found.filter((m) => { const y = yearOf(m); return y !== null && Math.abs(y - (t.year as number)) <= 1; }) : found;
  // confirm by TMDB number when the provider gave one
  if (t.tmdb) {
    for (const m of (close.length ? close : found).slice(0, 4)) {
      const full = await getJson<{ meta?: Meta }>(`${CINEMETA}/meta/${t.type}/${m.id}.json`).catch(() => ({ meta: undefined }));
      if (full.meta?.moviedb_id && String(full.meta.moviedb_id) === t.tmdb) return m.id;
    }
  }
  const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const exact = close.find((m) => names.some((n) => norm(n) === norm(m.name)));
  return (exact ?? close[0] ?? null)?.id ?? null;
}

/** The id add-ons are asked about: IMDb "tt…" for a film, "tt…:season:episode" for an episode. */
export const streamId = (imdb: string, t: Pick<TitleRef, "type" | "season" | "episode">) =>
  t.type === "series" && t.season !== undefined ? `${imdb}:${t.season}:${t.episode ?? 1}` : imdb;

/** Every add-on's sources for one id, in add-on order (only add-ons that serve that kind of id). */
export async function findSources(addons: Addon[], id: string, type: string): Promise<{ sources: Source[]; failed: string[] }> {
  const failed: string[] = [];
  const asked = addons.filter((a) => givesStream(a, type, id));
  const lists = await Promise.all(
    asked
      .map(async (a) => {
        try {
          const r = await getJson<{ streams?: Record<string, unknown>[] }>(`${a.url}/stream/${type}/${id}.json`, 15_000);
          return (r.streams ?? []).map((s): Source => {
            const hints = (s["behaviorHints"] ?? {}) as Record<string, unknown>;
            return {
              addon: a.name,
              ...(a.adult ? { adult: true } : {}),
              name: String(s["name"] ?? a.name),
              title: String(s["title"] ?? s["description"] ?? ""),
              ...(typeof s["url"] === "string" ? { url: s["url"] } : {}),
              ...(typeof s["infoHash"] === "string" ? { infoHash: s["infoHash"] } : {}),
              ...(typeof s["fileIdx"] === "number" ? { fileIdx: s["fileIdx"] } : {}),
              ...(typeof hints["filename"] === "string" ? { fileName: hints["filename"] } : {}),
            };
          });
        } catch {
          failed.push(a.name);
          return [];
        }
      }),
  );
  return { sources: lists.flat().filter((s) => s.url || s.infoHash), failed };
}

export function useImdb(t: TitleRef | null, otherName?: string) {
  return useQuery({
    queryKey: ["imdb", t?.type, t?.tmdb, t?.name, t?.year],
    enabled: t !== null,
    queryFn: () => findImdb(t as TitleRef, otherName),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/**
 * Each add-on is asked on its own, and its sources show as soon as it answers: a slow or broken
 * add-on can't hold up the others.
 */
export function useSources(addons: Addon[], id: string | null | undefined, type: string) {
  const asked = id ? addons.filter((a) => givesStream(a, type, id)) : [];
  const answers = useQueries({
    queries: asked.map((a) => ({
      queryKey: ["sources", a.url, type, id],
      queryFn: () => findSources([a], id as string, type),
      staleTime: 10 * 60_000,
      retry: false,
    })),
  });
  const waiting = answers.filter((q) => q.isPending).length;
  return {
    asked: asked.length,
    waiting,
    sources: answers.flatMap((q) => q.data?.sources ?? []),
    failed: answers.flatMap((q, i) => (q.error || q.data?.failed.length ? [(asked[i] as Addon).name] : [])),
  };
}
