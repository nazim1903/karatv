import { isNativeApp, isTvApp, openStreams } from "@/lib/native";
import { isApple } from "@/lib/apple";
import { useEffect, useRef, useState } from "react";

/**
 * Plays one live stream (HLS) full screen.
 *
 * The subscription allows one stream at a time, so a stream is always closed completely
 * before the next one opens, and a channel only starts once zapping has paused for a moment
 * (pressing ▲ five times opens one stream, not five).
 */

/** Channels in plain playlists are HLS (.m3u8) or a bare MPEG-TS stream; an address may not say which. */
const looksHls = (url: string) => /m3u8/i.test(url);

/** How the picture fills the screen. */
export const ASPECTS = ["fit", "fill", "stretch", "16:9", "4:3"] as const;
export type Aspect = (typeof ASPECTS)[number];
export const ASPECT_LABELS: Record<Aspect, string> = {
  fit: "Fit · whole picture",
  fill: "Fill · zoomed, no bars",
  stretch: "Stretch · full screen",
  "16:9": "16:9 widescreen",
  "4:3": "4:3",
};
const ASPECT_KEY = "sofatv-aspect";
export function savedAspect(): Aspect {
  try {
    const v = localStorage.getItem(ASPECT_KEY);
    return (ASPECTS as readonly string[]).includes(v ?? "") ? (v as Aspect) : "fit";
  } catch {
    return "fit";
  }
}
export function saveAspect(a: Aspect) {
  try {
    localStorage.setItem(ASPECT_KEY, a);
  } catch {
    /* not kept */
  }
}

/** 16:9 / 4:3: the largest box of that shape that fits the screen, with the picture stretched into it. */
export function videoBoxStyle(aspect: Aspect) {
  const ratio = aspect === "16:9" ? 16 / 9 : aspect === "4:3" ? 4 / 3 : null;
  const box = ratio
    ? { width: `min(100vw, ${100 * ratio}vh)`, height: `min(100vh, ${100 / ratio}vw)` }
    : { width: "100%", height: "100%" };
  const objectFit: "cover" | "contain" | "fill" = aspect === "fill" ? "cover" : aspect === "fit" ? "contain" : "fill";
  return { ...box, objectFit };
}

export type VideoState = { kind: "starting"; again?: boolean } | { kind: "playing" } | { kind: "error"; message: string };

/** A stream that drops is opened again by itself this many times before the error shows. */
const RECONNECTS = 3;

const ZAP_DELAY_MS = 450;

function explain(details: string, code: number | undefined): string {
  if (code === 401 || code === 403 || code === 458 || code === 509)
    return "The provider refused the stream. Is something else playing on your subscription right now?";
  if (code === 404) return "This channel is not available at the moment.";
  if (details.includes("manifest")) return "The channel did not answer. It may be off air.";
  return "The picture stopped. Press OK to try again.";
}

const VOLUME_KEY = "sofatv-volume";

/** play() was refused because sound needs a key press first (never in the Fire Stick app, which allows it). */
export function soundBlocked(e: unknown): boolean {
  return !isNativeApp() && e instanceof DOMException && e.name === "NotAllowedError";
}
export function savedVolume(): { volume: number; muted: boolean } {
  // on the Fire Stick the remote's volume buttons work the TV: the app stays at full volume
  if (isTvApp()) return { volume: 1, muted: false };
  try {
    const v = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? "null") as { volume?: number; muted?: boolean } | null;
    const volume = typeof v?.volume === "number" && v.volume >= 0 && v.volume <= 1 ? v.volume : 1;
    return { volume, muted: v?.muted === true };
  } catch {
    return { volume: 1, muted: false };
  }
}
export function saveVolume(volume: number, muted: boolean) {
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify({ volume, muted }));
  } catch {
    /* not kept */
  }
}

export function LiveVideo({
  src,
  onState,
  aspect = "fit",
  volume = 1,
  muted = false,
  onForcedMute,
}: {
  src: string;
  onState: (s: VideoState) => void;
  aspect?: Aspect;
  volume?: number;
  muted?: boolean;
  /** the browser refused to start with sound, so the stream started muted */
  onForcedMute?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const reconnects = useRef(0);
  useEffect(() => {
    reconnects.current = 0;
  }, [src]);
  const report = useRef(onState);
  report.current = onState;
  const forcedMute = useRef(onForcedMute);
  forcedMute.current = onForcedMute;
  const sound = useRef({ volume, muted });
  sound.current = { volume, muted };

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.volume = volume;
    el.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let cancelled = false;
    let hls: import("hls.js").default | null = null;
    let ts: import("mpegts.js").default.Player | null = null;
    // the app lets the page read streams from any server while a channel is on
    openStreams(true);
    report.current(reconnects.current > 0 ? { kind: "starting", again: true } : { kind: "starting" });
    const onPlaying = () => {
      reconnects.current = 0;
      report.current({ kind: "playing" });
    };
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    el.addEventListener("playing", onPlaying);
    // Safari playing the stream itself: it says only that it failed; open it again a few times
    const onError = () => {
      if (cancelled || !el.getAttribute("src")) return;
      if (reconnects.current < RECONNECTS) {
        reconnects.current += 1;
        report.current({ kind: "starting", again: true });
        retryTimer = setTimeout(() => setAttempt((n) => n + 1), 2000 * reconnects.current);
        return;
      }
      report.current({ kind: "error", message: "The channel did not play. It may be off air, or something else is playing on your subscription." });
    };
    el.addEventListener("error", onError);

    /** The stream stopped: open it again a few times before saying so. */
    const failed = (code: number | undefined, details: string) => {
      if (reconnects.current < RECONNECTS && code !== 404) {
        reconnects.current += 1;
        report.current({ kind: "starting", again: true });
        retryTimer = setTimeout(() => setAttempt((n) => n + 1), 2000 * reconnects.current);
        return;
      }
      report.current({ kind: "error", message: explain(details, code) });
    };
    const startPlaying = () => {
      el.volume = sound.current.volume;
      el.muted = sound.current.muted;
      el.play().catch((e: unknown) => {
        // browsers may block sound until a key is pressed: start muted rather than not at all
        // (only for that refusal: a start cut short by a reload is not a reason to mute)
        if (cancelled) return;
        if (!soundBlocked(e)) {
          void el.play().catch(() => undefined);
          return;
        }
        el.muted = true;
        forcedMute.current?.();
        void el.play().catch(() => undefined);
      });
    };

    const playTs = async () => {
      const { default: mpegts } = await import("mpegts.js");
      if (cancelled) return;
      if (!mpegts.isSupported()) return void playHls();
      mpegts.LoggingControl.enableAll = false;
      ts = mpegts.createPlayer({ type: "mpegts", isLive: true, url: src }, { liveBufferLatencyChasing: false, autoCleanupSourceBuffer: true });
      const stopped = (detail: string, code?: number) => {
        if (cancelled || !ts) return;
        const broken = ts;
        ts = null;
        setTimeout(() => broken.destroy(), 0); // not while it is still reporting
        // the server answered, but not with a bare stream: it may be a list of pieces
        const refused = detail === mpegts.ErrorDetails.NETWORK_STATUS_CODE_INVALID;
        if (!refused && el.readyState === 0 && !/\.ts(\?|$)/i.test(src)) return void playHls();
        failed(code, detail);
      };
      ts.on(mpegts.Events.ERROR, (_type: string, detail: string, info?: { code?: number }) => stopped(detail, info?.code));
      // a live stream has no end: a short answer is a list, a long one was cut off
      ts.on(mpegts.Events.LOADING_COMPLETE, () => stopped("ended"));
      ts.attachMediaElement(el);
      ts.load();
      startPlaying();
    };

    const playHls = async () => {
      const { default: Hls } = await import("hls.js");
      if (cancelled) return;
      // an iPhone / iPad / Mac: Safari plays live TV best by itself (and needs nothing from the
      // provider's servers that a web page would)
      const appleHls = isApple() && !!el.canPlayType("application/vnd.apple.mpegurl");
      if (!appleHls && Hls.isSupported()) {
        hls = new Hls({
          // live TV: start near the live edge, keep a modest buffer for the Fire Stick
          liveSyncDurationCount: 2,
          maxBufferLength: 30,
          backBufferLength: 30,
          manifestLoadingMaxRetry: 2,
          levelLoadingMaxRetry: 3,
          fragLoadingMaxRetry: 4,
        });
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal || cancelled) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls?.recoverMediaError();
            return;
          }
          hls?.destroy();
          hls = null;
          // the stream dropped: close it and open it again (a few times) before giving up
          failed(data.response?.code, String(data.details));
        });
        hls.loadSource(src);
        hls.attachMedia(el);
      } else if (el.canPlayType("application/vnd.apple.mpegurl")) {
        el.src = src; // Safari / iOS play HLS themselves
      } else {
        report.current({ kind: "error", message: "This device cannot play the stream." });
        return;
      }
      startPlaying();
    };

    const timer = window.setTimeout(() => void (looksHls(src) || isApple() ? playHls() : playTs()), ZAP_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (retryTimer) clearTimeout(retryTimer);
      el.removeEventListener("playing", onPlaying);
      el.removeEventListener("error", onError);
      // close the stream for real, so the one allowed connection is free for the next channel
      hls?.destroy();
      ts?.destroy();
      openStreams(false);
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [src, attempt]);

  // OK after an error: try again
  useEffect(() => {
    const retry = () => {
      reconnects.current = 0;
      setAttempt((n) => n + 1);
    };
    window.addEventListener("sofatv-retry", retry);
    return () => window.removeEventListener("sofatv-retry", retry);
  }, []);

  return (
    <div className="absolute inset-0 grid place-items-center bg-black">
      <video ref={video} style={videoBoxStyle(aspect)} className="bg-black" playsInline autoPlay />
    </div>
  );
}
