import { useSyncExternalStore } from "react";
import type { Channel } from "./data";
import { downloadText } from "./download";
import { guideKey, parseXmltv, type GuideProgramme, type GuideTable } from "./guide-parse";

/**
 * The TV guide: the playlist's own guide when it names one, and free public guides for the
 * countries of the groups you chose. Matched to the channels by their guide id and their name.
 * Inside the app, the app downloads and unpacks the files (about once every 12 hours); the page
 * reads them and a background worker turns them into a small table.
 */
const EPG = (f: string) => `https://epgshare01.online/epgshare01/epg_ripper_${f}.xml.gz`;
const BY_COUNTRY: Record<string, string[]> = {
  TR: [EPG("TR1"), "https://iptv-epg.org/files/epg-tr.xml.gz"],
  EXYU: [EPG("RS1"), EPG("HR1"), EPG("BA1")], EY: [EPG("RS1"), EPG("HR1"), EPG("BA1")],
  US: [EPG("US2")], CA: [EPG("CA2")], BE: [EPG("BE2")],
  ...Object.fromEntries(["UK", "DE", "FR", "IT", "ES", "NL", "RO", "GR", "PL", "SE", "PT", "IN", "AU", "CH", "AT", "DK", "NO", "FI", "HU", "CZ", "SK", "BG", "AL"]
    .map((c) => [c, [EPG(`${c}1`)]])),
};
/** Guide files are big: a small TV stick can only take a few. */
const MOST = 4;
let sources: string[] = [];

/** Which guides to use: called when the playlist or the chosen groups change. */
export function setGuideFrom(countries: string[], own: string[]): void {
  const next = [...new Set([...own, ...countries.flatMap((c) => BY_COUNTRY[c] ?? [])])].slice(0, MOST);
  if (next.join() === sources.join()) return;
  sources = next;
  if (started) reload();
}
const REFRESH = 6 * 3600_000;

let table: GuideTable = {};
let version = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Re-renders when the guide arrives (used by useNow, so every screen with times gets it). */
export function useGuideVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => 0);
}

/** The programmes of one real channel ([] when the free guides don't have it). */
export function guideFor(ch: Channel): GuideProgramme[] {
  for (const k of [ch.epgId, ch.name]) {
    if (!k) continue;
    const list = table[guideKey(k)];
    if (list) return list;
  }
  return [];
}

function parseHere(texts: string[], now: number): GuideTable {
  const t: GuideTable = {};
  for (const x of texts) parseXmltv(x, now, t);
  return t;
}

function parseInBackground(texts: string[], now: number): Promise<GuideTable> {
  try {
    const worker = new Worker(new URL("./guide-worker.ts", import.meta.url), { type: "module" });
    return new Promise((resolve) => {
      worker.onmessage = (e: MessageEvent<GuideTable>) => {
        resolve(e.data);
        worker.terminate();
      };
      // no background worker here: read it on the page instead (slower, but it works)
      worker.onerror = (e) => {
        e.preventDefault();
        worker.terminate();
        resolve(parseHere(texts, now));
      };
      worker.postMessage({ texts, now });
    });
  } catch {
    return Promise.resolve(parseHere(texts, now));
  }
}

let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;

async function load() {
  const from = sources;
  let read = 0;
  const next: GuideTable = {};
  // one after the other: several big files at once are too much for a TV stick
  for (const url of from) {
    try {
      const t = await parseInBackground([await downloadText(url, 12 * 60)], Date.now());
      for (const k of Object.keys(t)) next[k] ??= t[k] as GuideProgramme[];
      read++;
      if (from !== sources) return;
      // show each guide as soon as it is in
      if (version === 0 || Object.keys(table).length === 0 || read === from.length) publish(next);
    } catch {
      /* that guide is not there today */
    }
  }
  if (from !== sources || (from.length > 0 && read === 0)) return;
  if (read !== from.length || read === 0) publish(next);
}
function publish(t: GuideTable) {
  table = { ...t };
  version++;
  listeners.forEach((fn) => fn());
}
/** A few seconds later: several groups are often switched on one after the other. */
function reload() {
  clearTimeout(timer);
  timer = setTimeout(() => void load().catch(() => undefined), 4000);
}

/** Loads the guide a few seconds after start-up, then every 6 hours. */
export function startGuide(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  reload();
  setInterval(() => void load().catch(() => undefined), REFRESH);
}
