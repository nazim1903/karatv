import { useEffect, useState } from "react";
import { saveWatched, type Watched } from "./vod";

/**
 * Inside the Fire Stick / Android app, films and episodes play in the device's own video player
 * (MKV, HEVC, 4K, the subtitles and audio languages inside the file). These are the links to it.
 */
type Bridge = { isApp(): boolean; play(json: string): void };
type Done = { key: string; pos: number; dur: number; action: "back" | "ended" | "next" | "progress" | "restore"; meta?: Omit<Watched, "key" | "pos" | "dur" | "at"> };

const bridge = (): Bridge | null =>
  typeof window !== "undefined" ? ((window as unknown as { KaraTVNative?: Bridge }).KaraTVNative ?? null) : null;

export const isNativeApp = () => !!bridge();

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
