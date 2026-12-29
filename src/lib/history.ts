import { useEffect, useState } from "react";
import type { SubRef } from "./subtitles";

/**
 * What you watched: where you stopped in each film and episode, and which episodes you finished.
 * Kept on the device, and — when a home server is set in Settings — shared with every other
 * KaraTV (Fire Sticks, the Windows app, the iPhone copy) through web/server.mjs (/sync).
 *
 * Each entry carries the time it last changed (`at`); when two devices disagree the newest wins.
 * Forgotten entries stay a while as `gone`, so the other devices forget them too.
 */

/** One film or episode: key "f-<id>" (film) or "e-<id>" (episode). */
export type Watched = {
  key: string;
  pos: number; // seconds
  dur: number; // seconds
  at: number; // when it last changed
  title: string; // "Alone" or "Show · S1 E3"
  poster: string | null;
  ext: string;
  seriesId?: string;
  subs?: SubRef; // how to find its subtitles again
  done?: boolean; // watched to the end
  marked?: boolean; // ticked by hand (doesn't move your place in a series)
  upNext?: boolean; // the next episode after one you finished: not started yet
  gone?: boolean; // forgotten
};

const KEY = "sofatv-progress";
const DIRTY_KEY = "sofatv-progress-dirty";
const SYNC_KEY = "sofatv-sync";
const SYNC_REV_KEY = "sofatv-sync-rev";
const KEEP_STARTED = 60;
const KEEP_DONE = 5000;
const KEEP_GONE_MS = 60 * 24 * 3600_000;
const EVENT = "sofatv-progress";

/** Only provider films and episodes (older entries from Real-Debrid / add-ons are left out). */
const ours = (key: string) => /^(f|e)-/.test(key);

function readAll(): Record<string, Watched> {
  try {
    const all = (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Watched>) ?? {};
    for (const k of Object.keys(all)) if (!ours(k) || !all[k]) delete all[k];
    return all;
  } catch {
    return {};
  }
}

function prune(all: Record<string, Watched>): Record<string, Watched> {
  const list = Object.values(all).sort((x, y) => y.at - x.at);
  const now = Date.now();
  let started = 0;
  let done = 0;
  const kept: Record<string, Watched> = {};
  for (const w of list) {
    if (w.gone) {
      if (now - w.at < KEEP_GONE_MS) kept[w.key] = w;
    } else if (w.done) {
      if (++done <= KEEP_DONE) kept[w.key] = w;
    } else if (++started <= KEEP_STARTED) kept[w.key] = w;
  }
  return kept;
}

function writeAll(all: Record<string, Watched>, changed: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prune(all)));
    if (changed.length) {
      const dirty = new Set(readDirty());
      for (const k of changed) dirty.add(k);
      localStorage.setItem(DIRTY_KEY, JSON.stringify([...dirty]));
    }
  } catch {
    /* not kept */
  }
  window.dispatchEvent(new Event(EVENT));
  if (changed.length) pushSoon();
}

function readDirty(): string[] {
  try {
    const d = JSON.parse(localStorage.getItem(DIRTY_KEY) ?? "[]") as unknown;
    return Array.isArray(d) ? d.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

/** The entry for a film / episode (not forgotten ones). */
export function getWatched(key: string): Watched | null {
  const w = readAll()[key];
  return w && !w.gone ? w : null;
}

/** Where to start playing: where you stopped (5 s earlier, to pick up the thread), else the start. */
export function startOf(key: string): number {
  const w = getWatched(key);
  return w && !w.done && !w.upNext ? Math.max(0, w.pos - 5) : 0;
}

/**
 * Counted as finished. A film: the last 3 minutes (the credits), or 95 %. An episode: only its last
 * minute, so that stopping just before the ending doesn't skip to the next one — unless you went
 * on to the next episode yourself (`wentOn`), then the credits count as finished too.
 */
export const isFinished = (key: string, pos: number, dur: number, wentOn = false) =>
  dur > 0 && (key.startsWith("e-") && !wentOn ? pos > dur - 60 : pos > dur - 180 || pos / dur > 0.95);

/** Saved while playing (every 10 s, on pause and on leaving). */
export function saveWatched(w: Omit<Watched, "done" | "upNext" | "gone" | "marked">, wentOn = false): void {
  if (!ours(w.key)) return;
  const all = readAll();
  const before = all[w.key];
  const changed: string[] = [];
  if (isFinished(w.key, w.pos, w.dur, wentOn)) {
    if (!before?.done) {
      all[w.key] = { ...w, pos: w.dur, done: true };
      changed.push(w.key);
    }
  } else if (w.pos >= 30) {
    all[w.key] = { ...w };
    changed.push(w.key);
    // watching an episode: other "next episode" placeholders of that series have done their job
    if (w.seriesId)
      for (const o of Object.values(all))
        if (o.upNext && !o.gone && o.seriesId === w.seriesId && o.key !== w.key) {
          all[o.key] = { ...o, gone: true, at: Date.now() };
          changed.push(o.key);
        }
  } else return;
  writeAll(all, changed);
}

/** After finishing an episode: the next one shows in "continue watching" before it is started. */
export function saveUpNext(w: Omit<Watched, "pos" | "dur" | "done" | "upNext" | "gone" | "marked">): void {
  const all = readAll();
  const before = all[w.key];
  if (before && !before.gone) return;
  all[w.key] = { ...w, pos: 0, dur: 0, upNext: true };
  writeAll(all, [w.key]);
}

/** Mark a film / episode as watched, or not watched (forgets where you stopped too). */
export function markWatched(w: Omit<Watched, "pos" | "dur" | "at" | "done" | "upNext" | "gone" | "marked">, done: boolean): void {
  const all = readAll();
  const before = all[w.key];
  all[w.key] = done
    ? { ...w, pos: before?.dur ?? 0, dur: before?.dur ?? 0, at: Date.now(), done: true, marked: true }
    : { ...w, pos: 0, dur: 0, at: Date.now(), gone: true };
  writeAll(all, [w.key]);
}

/** Forget where you stopped: the titles whose key matches (one, or a whole group). */
export function removeWatched(match: (key: string) => boolean): void {
  const all = readAll();
  const changed: string[] = [];
  for (const w of Object.values(all))
    if (match(w.key) && !w.gone) {
      all[w.key] = { ...w, gone: true, at: Date.now() };
      changed.push(w.key);
    }
  writeAll(all, changed);
}

function useEntries(): Watched[] {
  const [list, setList] = useState<Watched[]>([]);
  useEffect(() => {
    const read = () => setList(Object.values(readAll()).filter((w) => !w.gone).sort((x, y) => y.at - x.at));
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);
  return list;
}

/** Everything watched or started (newest first), for ticks and progress bars. */
export const useHistory = useEntries;

/**
 * "Continue watching": films you started and haven't finished; for a series, the newest episode
 * you started (or the next one after the one you finished).
 */
export function useContinueWatching(): Watched[] {
  const all = useEntries();
  const seen = new Set<string>();
  return all.filter((w) => {
    const series = w.key.startsWith("e-") ? w.seriesId ?? w.key : null;
    if (series) {
      if (seen.has(series)) return false;
      seen.add(series);
    }
    return !w.done;
  });
}

/** What the player needs to carry on with a title from the history. */
export function resumeSearch(w: Watched) {
  return {
    ext: w.ext,
    title: w.title,
    ...(w.poster ? { poster: w.poster } : {}),
    ...(w.seriesId ? { series: w.seriesId } : {}),
    ...(w.subs ? { subs: w.subs } : {}),
  };
}

// --- sharing with the other devices (the home server) --------------------------------------

/** The iPhone copy is served by the home server itself: it shares with it unless told otherwise. */
const SERVED_BY_HOME = !!import.meta.env["VITE_HOME_SERVER"];

/** "192.168.4.24:3010" → "http://192.168.4.24:3010". Empty: not shared. */
export function normaliseSyncAddress(s: string): string {
  const t = s.trim().replace(/\/+$/, "");
  if (!t) return "";
  return /^https?:\/\//i.test(t) ? t : `http://${t}`;
}

export function savedSyncAddress(): string {
  if (typeof localStorage === "undefined") return "";
  const saved = localStorage.getItem(SYNC_KEY);
  if (saved !== null) return saved;
  return SERVED_BY_HOME && typeof location !== "undefined" ? location.origin : "";
}

export function saveSyncAddress(address: string): void {
  localStorage.setItem(SYNC_KEY, normaliseSyncAddress(address));
  // a new server: send everything once, and take everything it has
  localStorage.removeItem(SYNC_REV_KEY);
  localStorage.setItem(DIRTY_KEY, JSON.stringify(Object.keys(readAll())));
  void syncNow();
}

export type SyncStatus = { state: "off" } | { state: "working" } | { state: "ok"; at: number } | { state: "error"; message: string };
let status: SyncStatus = { state: "off" };
const STATUS_EVENT = "sofatv-sync-status";
function setStatus(s: SyncStatus) {
  status = s;
  window.dispatchEvent(new Event(STATUS_EVENT));
}

export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState<SyncStatus>(status);
  useEffect(() => {
    const on = () => setS(status);
    on();
    window.addEventListener(STATUS_EVENT, on);
    return () => window.removeEventListener(STATUS_EVENT, on);
  }, []);
  return s;
}

let running: Promise<void> | null = null;
let again = false;

/** Send what changed here, and take what changed elsewhere. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await syncOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce(): Promise<void> {
  const address = savedSyncAddress();
  if (!address) return setStatus({ state: "off" });
  if (status.state !== "ok") setStatus({ state: "working" });
  const all = readAll();
  const sent = readDirty().filter((k) => all[k]);
  const since = Number(localStorage.getItem(SYNC_REV_KEY) ?? "0") || 0;
  try {
    const res = await fetch(`${address}/sync`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ since, entries: sent.map((k) => all[k]) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`The home server answered ${res.status}.`);
    const body = (await res.json()) as { rev?: number; entries?: Watched[] };
    // what the others changed: the newest of each wins
    const now = readAll();
    let changed = false;
    for (const w of body.entries ?? []) {
      if (!w || typeof w.key !== "string" || !ours(w.key) || typeof w.at !== "number") continue;
      const mine = now[w.key];
      if (!mine || w.at > mine.at) {
        now[w.key] = w;
        changed = true;
      }
    }
    if (changed) {
      localStorage.setItem(KEY, JSON.stringify(prune(now)));
      window.dispatchEvent(new Event(EVENT));
    }
    // sent: no longer waiting (unless it changed again meanwhile)
    const left = readDirty().filter((k) => !sent.includes(k) || (readAll()[k]?.at ?? 0) !== all[k]?.at);
    localStorage.setItem(DIRTY_KEY, JSON.stringify(left));
    if (typeof body.rev === "number") localStorage.setItem(SYNC_REV_KEY, String(body.rev));
    setStatus({ state: "ok", at: Date.now() });
  } catch (e) {
    setStatus({ state: "error", message: e instanceof Error && e.name !== "TimeoutError" ? e.message : "The home server did not answer." });
  }
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;
function pushSoon() {
  if (!savedSyncAddress()) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void syncNow(), 3000);
}

/** At start-up: share now, then every minute while the app is on screen, and when it comes back. */
export function installSync(): void {
  if (typeof window === "undefined") return;
  void syncNow();
  setInterval(() => {
    if (document.visibilityState === "visible") void syncNow();
  }, 60_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncNow();
  });
}
