import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { setUpBefore } from "./first-run";
import { findImdb } from "./imdb";

/**
 * Subtitles from OpenSubtitles, through Stremio's free subtitle service (no account needed).
 * Titles are found by IMDb number: given directly (catalog / add-on titles), or matched from the
 * provider's name, year and TMDB number. The chosen language and size are remembered.
 */

/** What to find subtitles for. */
export type SubRef = {
  type: "movie" | "series";
  imdb?: string;
  name?: string;
  other?: string;
  year?: number;
  tmdb?: string;
  season?: number;
  episode?: number;
};

export type SubFile = { id: string; url: string; lang: string };
export type Cue = { start: number; end: number; text: string };

const SERVICE = "https://opensubtitles-v3.strem.io";

export const LANG_NAMES: Record<string, string> = {
  tur: "Türkçe", eng: "English", ger: "Deutsch", fre: "Français", spa: "Español", ita: "Italiano", dut: "Nederlands",
  por: "Português", pob: "Português (BR)", rus: "Русский", ara: "العربية", gre: "Ελληνικά", rum: "Română", ron: "Română",
  bul: "Български", pol: "Polski", swe: "Svenska", nor: "Norsk", dan: "Dansk", fin: "Suomi", hun: "Magyar", cze: "Čeština",
  per: "فارسی", heb: "עברית", alb: "Shqip", bos: "Bosanski", hrv: "Hrvatski", scc: "Srpski", srp: "Srpski", ukr: "Українська",
  aze: "Azərbaycan", kur: "Kurdî", chi: "中文", jpn: "日本語", kor: "한국어",
  // the same languages under their other codes
  deu: "Deutsch", fra: "Français", nld: "Nederlands", ces: "Čeština", ell: "Ελληνικά", fas: "فارسی", zho: "中文", sqi: "Shqip",
  est: "Eesti", lav: "Latviešu", lit: "Lietuvių", slk: "Slovenčina", slo: "Slovenčina", slv: "Slovenščina", vie: "Tiếng Việt",
  tha: "ไทย", ind: "Indonesia", may: "Melayu", msa: "Melayu", hin: "हिन्दी", ben: "বাংলা", cat: "Català", glg: "Galego",
  eus: "Euskara", baq: "Euskara", ice: "Íslenska", isl: "Íslenska", mac: "Македонски", mkd: "Македонски", geo: "ქართული",
  kat: "ქართული", arm: "Հայերեն", hye: "Հայերեն", spn: "Español (LatAm)", ea: "Español (LatAm)", pt: "Português", ze: "中文",
};
export const langName = (l: string) => LANG_NAMES[l] ?? l.toUpperCase();

/** Off until a language is chosen in Settings (devices set up before 1.10 keep the one they had). */
const unchosenLang = () => (setUpBefore() ? "rum" : null);

/** The choices in Settings, by name. */
export const LANG_CHOICES = [
  "alb", "ara", "aze", "bos", "bul", "chi", "cze", "dan", "dut", "eng", "fin", "fre", "ger", "gre", "heb", "hin", "hrv", "hun", "ind", "ita",
  "jpn", "kor", "kur", "nor", "per", "pob", "pol", "por", "rum", "rus", "slo", "slv", "spa", "srp", "swe", "tha", "tur", "ukr", "vie",
].sort((a, b) => (LANG_NAMES[a] ?? a).localeCompare(LANG_NAMES[b] ?? b));

/** The service mixes code styles ("ger" / "deu"): find the code it used for a language. */
export const sameLang = (langs: string[], want: string | null) => (want ? langs.find((l) => l === want || langName(l) === langName(want)) ?? null : null);

/** The chosen language first, then the rest by name. */
export function sortedLangs(files: SubFile[]): string[] {
  const langs = [...new Set(files.map((f) => f.lang))];
  const want = typeof window === "undefined" ? null : savedSubPrefs().lang;
  const rank = (l: string) => (want && langName(l) === langName(want) ? 0 : 1);
  return langs.sort((a, b) => rank(a) - rank(b) || langName(a).localeCompare(langName(b)));
}

export async function subtitleList(ref: SubRef): Promise<SubFile[]> {
  let imdb = ref.imdb ?? null;
  if (!imdb && ref.name) imdb = await findImdb({ type: ref.type, name: ref.name, ...(ref.year ? { year: ref.year } : {}), ...(ref.tmdb ? { tmdb: ref.tmdb } : {}) }, ref.other);
  if (!imdb) return [];
  const id = ref.type === "series" ? `${imdb}:${ref.season ?? 1}:${ref.episode ?? 1}` : imdb;
  const res = await fetch(`${SERVICE}/subtitles/${ref.type}/${id}.json`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return [];
  const d = (await res.json()) as { subtitles?: { id?: string; url?: string; lang?: string }[] };
  return (d.subtitles ?? [])
    .filter((s): s is { id?: string; url: string; lang: string } => typeof s.url === "string" && typeof s.lang === "string")
    .map((s, i) => ({ id: s.id ?? String(i), url: s.url, lang: s.lang }));
}

const toSecs = (h: string, m: string, s: string, ms: string) => Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;

/** SRT or WebVTT -> cues. Formatting tags are dropped (the overlay has its own style). */
export function parseSubtitles(text: string): Cue[] {
  const cues: Cue[] = [];
  const blocks = text.replace(/\r/g, "").replace(/^﻿/, "").split(/\n{2,}/);
  const time = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;
  for (const b of blocks) {
    const lines = b.split("\n");
    const at = lines.findIndex((l) => time.test(l));
    if (at < 0) continue;
    const m = time.exec(lines[at] as string) as RegExpExecArray;
    const body = lines
      .slice(at + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .trim();
    if (!body) continue;
    cues.push({ start: toSecs(m[1] ?? "0", m[2] as string, m[3] as string, m[4] as string), end: toSecs(m[5] ?? "0", m[6] as string, m[7] as string, m[8] as string), text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export async function loadCues(url: string): Promise<Cue[]> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`The subtitle file answered ${res.status}.`);
  return parseSubtitles(await res.text());
}

/** The cue showing at a moment (cues are sorted; a few may overlap). */
export function cueAt(cues: Cue[], t: number): string | null {
  let lo = 0, hi = cues.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((cues[mid] as Cue).start <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const shown: string[] = [];
  for (let i = found; i >= 0 && i > found - 4; i--) {
    const c = cues[i] as Cue;
    if (c.start <= t && t < c.end) shown.unshift(c.text);
  }
  return shown.length ? shown.join("\n") : null;
}

// --- remembered choice ---------------------------------------------------------------------

export type SubSize = "s" | "m" | "l";
export type SubPrefs = { lang: string | null; size: SubSize };
const PREFS = "sofatv-subs";

export function savedSubPrefs(): SubPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS) ?? "null") as Partial<SubPrefs> | null;
    const lang = v && "lang" in v ? (typeof v.lang === "string" ? v.lang : null) : unchosenLang();
    return { lang, size: v?.size === "s" || v?.size === "l" ? v.size : "m" };
  } catch {
    return { lang: null, size: "m" };
  }
}
export const saveSubPrefs = (p: SubPrefs) => {
  localStorage.setItem(PREFS, JSON.stringify(p));
  window.dispatchEvent(new Event(PREFS));
};

/** The saved defaults, kept up to date when Settings changes them. */
export function useSubPrefs(): SubPrefs {
  const [p, setP] = useState<SubPrefs>({ lang: null, size: "m" });
  useEffect(() => {
    const read = () => setP(savedSubPrefs());
    read();
    window.addEventListener(PREFS, read);
    return () => window.removeEventListener(PREFS, read);
  }, []);
  return p;
}

export function useSubtitleList(ref: SubRef | undefined) {
  return useQuery({
    queryKey: ["subtitles", ref?.type, ref?.imdb, ref?.name, ref?.year, ref?.tmdb, ref?.season, ref?.episode],
    enabled: !!ref && (!!ref.imdb || !!ref.name),
    queryFn: () => subtitleList(ref as SubRef),
    staleTime: 6 * 60 * 60_000,
  });
}

/** Read a SubRef out of the page address (anything odd is dropped). */
export function readSubRef(v: unknown): SubRef | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (o["type"] !== "movie" && o["type"] !== "series") return undefined;
  const s = (k: string) => (typeof o[k] === "string" && o[k] ? { [k]: o[k] as string } : {});
  const n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? { [k]: o[k] as number } : {});
  const ref = { type: o["type"], ...s("imdb"), ...s("name"), ...s("other"), ...s("tmdb"), ...n("year"), ...n("season"), ...n("episode") } as SubRef;
  return ref.imdb || ref.name ? ref : undefined;
}
