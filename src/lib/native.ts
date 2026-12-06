import { useEffect, useState } from "react";
import { saveWatched, type Watched } from "./vod";

/**
 * Inside the Fire Stick / Android app, films and episodes play in the device's own video player
 * (in the Windows app: mpv) — MKV, HEVC, 4K, the subtitles and audio languages inside the file.
 * These are the links to it.
 */
type Bridge = { isApp(): boolean; desktop?(): boolean; play(json: string): void; request?(id: string, json: string): void; exit?(): void };
type Done = { key: string; pos: number; dur: number; action: "back" | "ended" | "next" | "progress" | "restore"; meta?: Omit<Watched, "key" | "pos" | "dur" | "at"> };

const bridge = (): Bridge | null =>
  typeof window !== "undefined" ? ((window as unknown as { KaraTVNative?: Bridge }).KaraTVNative ?? null) : null;

export const isNativeApp = () => !!bridge();

/** The Fire Stick / Android app (a TV: its remote works the TV's volume). The Windows app is a PC. */
export const isTvApp = () => {
  const b = bridge();
  return !!b && !b.desktop?.();
};

/**
 * An Amazon Fire TV device (model names start with "AFT"; the KaraTV app adds "AmazonFireTV"): its remote has CH+/CH− buttons, so
 * ▲▼ stay for moving around. Remotes without them (like the Mi Box) change channel with ▲▼.
 */
export const isFireTv = () => typeof navigator !== "undefined" && /\bAFT[A-Z0-9]+|AmazonFireTV/.test(navigator.userAgent);

/** True inside the app (decided after the page starts, so the first render matches). */
export function useNativeApp(): boolean {
  const [v, setV] = useState(false);
  useEffect(() => setV(isNativeApp()), []);
  return v;
}

export type NativePlay = {
  key: string;
  url: string;
  title: string;
  start: number;
  lang: string | null;
  size: string;
  next: boolean;
  subs: { url: string; lang: string; label: string }[];
  meta: Omit<Watched, "key" | "pos" | "dur" | "at">;
};

export function playNative(p: NativePlay): void {
  bridge()?.play(JSON.stringify(p));
}

let listener: ((d: Done) => void) | null = null;
/** The player page hears when the film closes (to go back, or on to the next episode). */
export function onNativeDone(fn: (d: Done) => void): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

/** The app calls this when the player closes, and at start-up for a film that was on when it was closed. */
export function installNativeResults(): void {
  if (typeof window === "undefined") return;
  (window as unknown as { __karatvPlayerDone: (d: Done) => boolean }).__karatvPlayerDone = (d) => {
    if (d.meta && d.dur > 0) saveWatched({ ...d.meta, key: d.key, pos: d.pos, dur: d.dur, at: Date.now() });
    if (d.action !== "restore" && d.action !== "progress") listener?.(d);
    return true;
  };
}

/**
 * fetch() for Real-Debrid: inside the app the request is made by the app itself (Real-Debrid
 * refuses requests from the app's built-in browser); everywhere else it's the normal fetch.
 */
export function appFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal } = {}): Promise<Response> {
  const b = bridge();
  if (!b?.request) return fetch(url, init);
  const w = window as unknown as { __karatvHttp?: (id: string, r: { status?: number; body?: string; error?: string }) => void };
  const waiting = (pending ??= new Map<string, (r: { status?: number; body?: string; error?: string }) => void>());
  w.__karatvHttp ??= (id, r) => {
    const done = waiting.get(id);
    waiting.delete(id);
    done?.(r);
  };
  const id = String(++lastId);
  return new Promise((resolve, reject) => {
    init.signal?.addEventListener("abort", () => {
      waiting.delete(id);
      reject(new Error("The request took too long."));
    });
    waiting.set(id, (r) => {
      if (r.error !== undefined || r.status === undefined) reject(new TypeError(r.error ?? "Failed to fetch"));
      else resolve(new Response(r.status === 204 ? null : (r.body ?? ""), { status: r.status }));
    });
    b.request!(id, JSON.stringify({ url, method: init.method ?? "GET", headers: init.headers ?? {}, ...(init.body !== undefined ? { body: init.body } : {}) }));
  });
}
let pending: Map<string, (r: { status?: number; body?: string; error?: string }) => void> | undefined;
let lastId = 0;

/** Close the app (only inside the Fire Stick / Android app). */
export const exitApp = () => bridge()?.exit?.();
