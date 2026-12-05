import { useSyncExternalStore } from "react";
import type { Channel } from "./data";
import { guideKey, parseXmltv, type GuideProgramme, type GuideTable } from "./guide-parse";

/**
 * The TV guide. The provider sends none, so it comes from free public guides for Turkey; it is
 * matched to the channels by their guide id and their name. Inside the Fire Stick app the app
 * downloads and unpacks the guide files (about once every 12 hours); the page reads them and
 * a background worker turns them into a small table.
 */
export const GUIDE_SOURCES = [
  "https://epgshare01.online/epgshare01/epg_ripper_TR1.xml.gz",
  "https://iptv-epg.org/files/epg-tr.xml.gz",
];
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

type Bridge = { guide?(id: string, url: string): void };
let nextId = 0;
const waiting = new Map<string, (r: { path?: string; error?: string }) => void>();

/** One guide file as text: inside the app the app fetches and unpacks it; elsewhere fetch (if the site allows). */
async function guideText(url: string): Promise<string> {
  const b = (window as unknown as { KaraTVNative?: Bridge }).KaraTVNative;
  if (b?.guide) {
    const w = window as unknown as { __karatvGuide?: (id: string, r: { path?: string; error?: string }) => void };
    w.__karatvGuide ??= (id, r) => {
      waiting.get(id)?.(r);
      waiting.delete(id);
    };
    const id = String(++nextId);
    const path = await new Promise<string>((resolve, reject) => {
      waiting.set(id, (r) => (r.path ? resolve(r.path) : reject(new Error(r.error ?? "guide failed"))));
      b.guide!(id, url);
    });
    return (await fetch(path)).text();
  }
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).text();
  }
  return new TextDecoder().decode(buf);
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
/** Loads the guide a few seconds after start-up, then every 6 hours (only with a playlist saved). */
export function startGuide(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const load = async () => {
    const texts = (await Promise.allSettled(GUIDE_SOURCES.map(guideText)))
      .flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (texts.length === 0) return;
    table = await parseInBackground(texts, Date.now());
    version++;
    listeners.forEach((fn) => fn());
  };
  setTimeout(() => void load().catch(() => undefined), 4000);
  setInterval(() => void load().catch(() => undefined), REFRESH);
}
