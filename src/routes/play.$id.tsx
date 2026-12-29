import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Captions, Pause, Play, RotateCcw, RotateCw, SkipForward, ArrowLeft } from "lucide-react";
import { SubtitlePanel, SubtitleText, useSubtitles } from "@/components/subtitles";
import { langName, readSubRef, sameLang, savedSubPrefs, sortedLangs, useSubtitleList, type SubRef } from "@/lib/subtitles";
import { onNativeDone, playNative, useNativeApp } from "@/lib/native";
import { ASPECTS, ASPECT_LABELS, saveAspect, savedAspect, saveVolume, savedVolume, soundBlocked, videoBoxStyle, type Aspect } from "@/components/live-video";
import { Btn, ScreenControls, VolumeControls } from "@/components/player-controls";
import { useAccount } from "@/lib/channels";
import { enterFullscreen, exitFullscreen, toggleFullscreen } from "@/lib/fullscreen";
import { episodeName, fmtDuration, useSeriesInfo, useVodUrl, type Episode } from "@/lib/vod";
import { isFinished, saveUpNext, saveWatched, startOf } from "@/lib/history";

/** A film or episode from the IPTV provider. `from`: start here (seconds), else where you stopped. */
type PlaySearch = { ext: string; title: string; poster?: string; series?: string; from?: number; subs?: SubRef };

/** The "next episode" card shows in the last 30 s and counts down 10 s. */
const CARD_AT = 30;
const COUNTDOWN = 10;

export const Route = createFileRoute("/play/$id")({
  validateSearch: (s: Record<string, unknown>): PlaySearch => ({
    ext: typeof s["ext"] === "string" && /^[a-z0-9]{2,5}$/i.test(s["ext"]) ? s["ext"] : "mp4",
    title: typeof s["title"] === "string" ? s["title"] : "",
    ...(typeof s["poster"] === "string" ? { poster: s["poster"] } : {}),
    ...(typeof s["series"] === "string" ? { series: s["series"] } : {}),
    ...(typeof s["from"] === "number" ? { from: s["from"] } : {}),
    ...(readSubRef(s["subs"]) ? { subs: readSubRef(s["subs"]) as SubRef } : {}),
  }),
  head: () => ({
    meta: [
      { title: "KaraTV — Now playing" },
      { name: "description", content: "Full-screen player." },
      { property: "og:title", content: "KaraTV — Now playing" },
      { property: "og:description", content: "Full-screen player." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VodPlayer,
});

const ASPECT_SHORT: Record<Aspect, string> = { fit: "Fit", fill: "Fill", stretch: "Stretch", "16:9": "16:9", "4:3": "4:3" };
const toolbarButtons = () => Array.from(document.querySelectorAll<HTMLElement>("[data-toolbar]"));

/**
 * Films and episodes. Keys: ◀ ▶ back 10 s / forward 30 s (or move along the toolbar once a
 * button has the focus) · ▼ to the toolbar, ▲ away from it · OK play/pause (or press the button
 * in focus) · Space play/pause · M mute · + − volume · A / ☰ picture size · F full screen.
 * It carries on where you stopped. In a series, a card offers the next episode in the last
 * 30 seconds and plays it after a 10-second countdown (OK: now · Back: stay); ⏭ / N any time.
 */
function VodPlayer() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const account = useAccount();
  const isEpisode = id.startsWith("e-");
  const realId = id.slice(2);
  const { src, missing } = useVodUrl(account, isEpisode ? "episode" : "film", realId, search.ext);

  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [paused, setPaused] = useState(false);
  const [state, setState] = useState<"starting" | "playing" | "waiting" | "error">("starting");
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (missing) setState("error");
  }, [missing]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // subtitles: found online by the title (the ones inside the files can't be read by a browser)
  const subs = useSubtitles(search.subs, video);
  const [subsOpen, setSubsOpen] = useState(false);
  const toggleSubs = useCallback(() => {
    setSubsOpen((o) => !o);
  }, []);
  // opening the subtitle row puts the focus on the current choice
  useEffect(() => {
    if (!subsOpen) return;
    const id = requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-sub-current]")?.focus());
    return () => cancelAnimationFrame(id);
  }, [subsOpen]);

  // the next episode, for series
  const series = useSeriesInfo(isEpisode && search.series ? account : null, search.series ?? null);
  const episodes = series.data?.episodes ?? [];
  const at = episodes.findIndex((e) => e.id === realId);
  const next: Episode | undefined = at >= 0 ? episodes[at + 1] : undefined;
  const seriesName = series.data?.name.replace(/\s*\(\d{4}\)\s*$/, "") ?? "";
  const nextLabel = next ? `S${next.season} E${next.number} · ${episodeName(next)}` : "";
  const nextTitle = next ? `${seriesName} · S${next.season} E${next.number}` : "";

  // picture shape, sound, full screen (shared with live TV, remembered)
  const [aspect, setAspect] = useState<Aspect>("fit");
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback((text: string) => {
    setNote(text);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 2000);
  }, []);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    setAspect(savedAspect());
    const v = savedVolume();
    setVolumeState(v.volume);
    setMuted(v.muted);
    enterFullscreen();
    const on = () => setFullscreen(!!document.fullscreenElement);
    on();
    document.addEventListener("fullscreenchange", on);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      exitFullscreen();
    };
  }, []);
  useEffect(() => {
    const el = video.current;
    if (el) {
      el.volume = volume;
      el.muted = muted;
    }
  }, [volume, muted]);
  const nextAspect = useCallback(() => {
    setAspect((a) => {
      const n = ASPECTS[(ASPECTS.indexOf(a) + 1) % ASPECTS.length] ?? "fit";
      saveAspect(n);
      flash(`Picture: ${ASPECT_LABELS[n]}`);
      return n;
    });
  }, [flash]);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    setMuted(v === 0);
    saveVolume(v, v === 0);
  }, []);
  const toggleMute = useCallback(() => {
    setMuted((m) => {
      if (m && volumeRef.current === 0) setVolumeState(0.5);
      saveVolume(m && volumeRef.current === 0 ? 0.5 : volumeRef.current, !m);
      return !m;
    });
  }, []);

  const show = useCallback(() => {
    setVisible(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setVisible(false);
      const f = document.activeElement as HTMLElement | null;
      if (f?.dataset["toolbar"] !== undefined) f.blur();
    }, 5000);
  }, []);
  useEffect(() => {
    show();
  }, [id, show]);

  const goBack = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: "/movies" });
  }, [navigate]);

  // where you stopped: saved every 10 s, on pause and on leaving
  const meta = useRef({ title: search.title, poster: search.poster ?? null, ext: search.ext, series: search.series, subs: search.subs });
  meta.current = { title: search.title, poster: search.poster ?? null, ext: search.ext, series: search.series, subs: search.subs };
  const nextRef = useRef<{ ep: Episode; title: string } | null>(null);
  nextRef.current = next && search.series ? { ep: next, title: nextTitle } : null;
  /** After the end of an episode: the next one waits in "continue watching". */
  const keepNext = useCallback((pos: number, dur: number, wentOn: boolean) => {
    const n = nextRef.current;
    if (!n || !isFinished(id, pos, dur, wentOn)) return;
    saveUpNext({
      key: `e-${n.ep.id}`,
      at: Date.now() + 1,
      title: n.title,
      poster: meta.current.poster,
      ext: n.ep.ext,
      ...(meta.current.series ? { seriesId: meta.current.series } : {}),
      ...(meta.current.subs ? { subs: { ...meta.current.subs, season: n.ep.season, episode: n.ep.number } } : {}),
    });
  }, [id]);
  /** The episode you left for the next one (its credits count as watched). */
  const leftForNext = useRef<string | null>(null);
  const save = useCallback(() => {
    const el = video.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const wentOn = leftForNext.current === id;
    saveWatched({
      key: id,
      pos: el.currentTime,
      dur: el.duration,
      at: Date.now(),
      title: meta.current.title,
      poster: meta.current.poster,
      ext: meta.current.ext,
      ...(meta.current.series ? { seriesId: meta.current.series } : {}),
      ...(meta.current.subs ? { subs: meta.current.subs } : {}),
    }, wentOn);
    keepNext(el.currentTime, el.duration, wentOn);
  }, [id, keepNext]);
  useEffect(() => {
    const t = setInterval(save, 10_000);
    return () => {
      clearInterval(t);
      save();
    };
  }, [save]);

  const playNext = useCallback(() => {
    if (!next || !search.series) return;
    leftForNext.current = id;
    save();
    void navigate({
      to: "/play/$id",
      params: { id: `e-${next.id}` },
      search: {
        ext: next.ext,
        title: `${seriesName} · S${next.season} E${next.number}`,
        series: search.series,
        ...(search.poster ? { poster: search.poster } : {}),
        ...(search.subs ? { subs: { ...search.subs, season: next.season, episode: next.number } } : {}),
      },
      replace: true,
    });
  }, [next, search.series, search.poster, search.subs, seriesName, navigate, save, id]);

  // the "next episode" card: the last 30 s of an episode, counting down 10 s (Back hides it)
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => setDismissed(false), [id]);
  const remaining = dur > 0 ? dur - time : Infinity;
  const cardOn = !!next && dur > 300 && remaining <= CARD_AT && !dismissed && state !== "error";
  const countdown = Math.max(0, Math.ceil(remaining - (CARD_AT - COUNTDOWN)));
  useEffect(() => {
    if (cardOn && countdown === 0 && !paused) playNext();
  }, [cardOn, countdown, paused, playNext]);

  // load the file, and carry on where you stopped (5 s earlier, to pick up the thread)
  useEffect(() => {
    const el = video.current;
    if (!el || !src) return;
    setState("starting");
    setTime(0);
    setDur(0);
    const start = search.from ?? startOf(id);
    const onMeta = () => {
      setDur(el.duration);
      if (start > 0 && start < el.duration - 60) el.currentTime = start;
    };
    el.addEventListener("loadedmetadata", onMeta, { once: true });
    el.src = src;
    el.play().catch((e: unknown) => {
      if (!soundBlocked(e)) {
        void el.play().catch(() => undefined);
        return;
      }
      el.muted = true;
      setMuted(true);
      flash("Sound is off · press M or the speaker button");
      void el.play().catch(() => undefined);
    });
    return () => {
      el.removeEventListener("loadedmetadata", onMeta);
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
    // the start point is read once per title
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, id]);

  const seekBy = useCallback((secs: number) => {
    const el = video.current;
    if (!el || !Number.isFinite(el.duration)) return;
    el.currentTime = Math.min(Math.max(0, el.currentTime + secs), Math.max(0, el.duration - 1));
    setTime(el.currentTime);
  }, []);
  const togglePlay = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }, []);

  const latest = useRef({ visible, cardOn });
  latest.current = { visible, cardOn };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      const back = k === "Escape" || k === "Backspace" || k === "GoBack" || k === "BrowserBack";
      // the next-episode card: Back hides it (and stays), OK plays the next episode now
      if (latest.current.cardOn && (back || (k === "Enter" && (document.activeElement as HTMLElement | null)?.dataset["toolbar"] === undefined))) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (back) setDismissed(true);
        else playNext();
        return;
      }
      if (back) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const focused = document.activeElement as HTMLElement | null;
      const onToolbar = focused?.dataset["toolbar"] !== undefined && latest.current.visible;
      if (k === "a" || k === "A" || k === "ContextMenu" || k === "Menu") nextAspect();
      else if (k === "f" || k === "F") toggleFullscreen();
      else if (k === "m" || k === "M" || k === "AudioVolumeMute") toggleMute();
      else if (k === "c" || k === "C" || k === "Subtitle" || k === "ClosedCaptionToggle") toggleSubs();
      else if (k === "+" || k === "=" || k === "AudioVolumeUp") setVolume(Math.min(1, Math.round((volumeRef.current + 0.1) * 10) / 10));
      else if (k === "-" || k === "_" || k === "AudioVolumeDown") setVolume(Math.max(0, Math.round((volumeRef.current - 0.1) * 10) / 10));
      else if (k === " " || k === "MediaPlayPause" || k === "MediaPlay" || k === "MediaPause") togglePlay();
      else if (k === "MediaRewind" || k === "j" || k === "J") seekBy(-10);
      else if (k === "MediaFastForward" || k === "l" || k === "L") seekBy(30);
      else if (k === "MediaTrackNext" || k === "n" || k === "N") playNext();
      else if (k === "ArrowLeft" || k === "ArrowRight") {
        if (onToolbar) {
          const b = toolbarButtons();
          const i = b.indexOf(focused as HTMLElement);
          b[Math.min(b.length - 1, Math.max(0, i + (k === "ArrowRight" ? 1 : -1)))]?.focus();
        } else seekBy(k === "ArrowRight" ? 30 : -10);
      } else if (k === "ArrowDown") {
        if (!onToolbar) toolbarButtons().find((b) => b.dataset["play"] !== undefined)?.focus();
      } else if (k === "ArrowUp") {
        // from the buttons up into the subtitle row, else away from the buttons
        const inPanel = focused?.closest("[data-sub-panel]");
        if (subsOpen && onToolbar && !inPanel) document.querySelector<HTMLElement>("[data-sub-current]")?.focus();
        else focused?.blur();
      }
      else if (k === "Enter") {
        if (state === "error") window.location.reload();
        else if (onToolbar) focused?.click();
        else togglePlay();
      }
      show();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [show, nextAspect, toggleMute, setVolume, togglePlay, seekBy, playNext, state, toggleSubs, subsOpen]);


  // --- inside the Fire Stick app: the device's own player plays it -------------------------
  const native = useNativeApp();
  const subList = useSubtitleList(search.subs);
  const launched = useRef<string | null>(null);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!native) return;
    setWaited(false);
    // don't wait for the subtitle list / episode list for ever
    const t = setTimeout(() => setWaited(true), 6000);
    return () => clearTimeout(t);
  }, [native, id]);
  useEffect(() => {
    if (!native || !src || launched.current === id) return;
    const ready =
      waited ||
      ((!search.subs || !subList.isPending) && (!isEpisode || !search.series || !series.isPending));
    if (!ready) return;
    launched.current = id;
    const prefs = savedSubPrefs();
    const files = subList.data ?? [];
    const want = sameLang(sortedLangs(files), prefs.lang);
    const pick = [
      ...files.filter((f) => f.lang === want).slice(0, 3),
      // and one in every other language, by name
      ...sortedLangs(files).filter((l) => l !== want).flatMap((l) => files.filter((f) => f.lang === l).slice(0, 1)),
    ];
    const start = search.from ?? startOf(id);
    playNative({
      key: id,
      url: src,
      title: search.title,
      start,
      lang: prefs.lang,
      size: prefs.size,
      next: !!next,
      ...(next ? { nextTitle: nextLabel, ...(next.still ? { nextStill: next.still } : {}) } : {}),
      subs: pick.map((f) => ({ url: f.url, lang: f.lang, label: langName(f.lang) })),
      meta: {
        title: search.title,
        poster: search.poster ?? null,
        ext: search.ext,
        ...(search.series ? { seriesId: search.series } : {}),
        ...(search.subs ? { subs: search.subs } : {}),
      },
    });
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () =>
      onNativeDone((d) => {
        if (d.key !== id) return;
        keepNext(d.pos, d.dur, d.action === "next");
        if (d.action === "next") playNext();
        else goBack();
      }),
    [id, playNext, goBack, keepNext],
  );

  const barShown = visible || paused || state !== "playing" || subsOpen;
  const ToggleIcon = paused ? Play : Pause;

  if (native && src)
    return (
      <div className="grid h-screen w-screen place-items-center bg-black">
        <div className="text-center">
          <div className="text-5xl font-black">{search.title}</div>
          <div className="mt-6 text-3xl text-muted-foreground">Opening the player…</div>
        </div>
      </div>
    );

  if (!src) return <div className="grid h-screen place-items-center text-3xl">Add your playlist in Settings first. Press Back.</div>;

  return (
    <div className={`relative h-screen w-screen overflow-hidden bg-black ${barShown ? "" : "cursor-none"}`} onDoubleClick={toggleFullscreen} onMouseMove={show}>
      <div className="absolute inset-0 grid place-items-center bg-black" onClick={togglePlay}>
        <video
          ref={video}
          style={videoBoxStyle(aspect)}
          className="bg-black"
          playsInline
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onDurationChange={(e) => setDur(e.currentTarget.duration)}
          onPlaying={() => {
            setState("playing");
            setPaused(false);
          }}
          onPause={() => {
            setPaused(true);
            save();
          }}
          onWaiting={() => setState((s) => (s === "starting" ? s : "waiting"))}
          onError={() => setState("error")}
          onEnded={() => {
            save();
            if (next && !dismissed) playNext();
            else goBack();
          }}
        />
      </div>

      <SubtitleText subs={subs} raised={barShown} high={subsOpen} />
      {cardOn && next && (
        <NextCard label={nextLabel} still={next.still ?? search.poster ?? null} countdown={countdown} paused={paused} raised={barShown}
          onPlay={playNext} onHide={() => setDismissed(true)} />
      )}
      {note && <div className="pointer-events-none absolute top-12 right-16 rounded-2xl bg-background/80 px-8 py-4 text-3xl font-bold">{note}</div>}

      {(state === "starting" || state === "waiting") && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 grid place-items-center">
          <div className="flex items-center gap-6 rounded-3xl bg-background/70 px-10 py-6 text-4xl font-semibold">
            <span className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            {state === "starting" ? "Starting…" : "Loading…"}
          </div>
        </div>
      )}
      {state === "error" && (
        <div className="absolute inset-x-0 top-1/3 grid place-items-center">
          <div className="max-w-4xl rounded-3xl bg-background/85 px-12 py-8 text-center text-4xl font-semibold">
            This file did not play. The provider may not have it, or this device can't play its format.
            <div className="mt-4 text-2xl text-muted-foreground">OK to try again · Back to leave</div>
          </div>
        </div>
      )}

      <div className={`pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-background/95 via-background/70 to-transparent px-16 pt-24 pb-8 transition-all duration-300 ${barShown ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0"}`}>
        <div className="truncate text-5xl font-black">{search.title || "Now playing"}</div>
        {subsOpen && <div data-sub-panel><SubtitlePanel subs={subs} /></div>}

        {/* time and the seek bar: click anywhere on it to jump there */}
        <div className={`mt-5 flex items-center gap-6 text-2xl tabular-nums ${barShown ? "pointer-events-auto" : ""}`}>
          <span className="w-28">{fmtDuration(time)}</span>
          <div
            role="slider"
            aria-label="Position"
            aria-valuemin={0}
            aria-valuemax={Math.round(dur) || 0}
            aria-valuenow={Math.round(time)}
            className="relative h-10 flex-1 cursor-pointer"
            onClick={(e) => {
              const el = video.current;
              if (!el || !dur) return;
              const r = e.currentTarget.getBoundingClientRect();
              el.currentTime = ((e.clientX - r.left) / r.width) * dur;
              setTime(el.currentTime);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <div className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/20">
              <div className="h-full rounded-full bg-primary" style={{ width: `${dur ? (time / dur) * 100 : 0}%` }} />
            </div>
          </div>
          <span className="w-28 text-right text-muted-foreground">{dur ? `-${fmtDuration(dur - time)}` : ""}</span>
        </div>

        <div className={`mt-4 flex items-center gap-4 ${barShown ? "pointer-events-auto" : ""}`}>
          <Btn label="Back" onClick={goBack}><ArrowLeft className="h-8 w-8" /></Btn>
          <PlayButton paused={paused} onClick={togglePlay} icon={<ToggleIcon className="h-8 w-8" />} />
          <Btn label="Back 10 seconds" onClick={() => seekBy(-10)}><RotateCcw className="h-7 w-7" /></Btn>
          <Btn label="Forward 30 seconds" onClick={() => seekBy(30)}><RotateCw className="h-7 w-7" /></Btn>
          {next && (
            <Btn label="Next episode" onClick={playNext}><SkipForward className="h-7 w-7" /></Btn>
          )}
          <Btn label="Subtitles" onClick={toggleSubs} wide>
            <Captions className="h-8 w-8" />
            <span className="max-w-40 truncate">{subs.active ? langName(subs.active) : "Off"}</span>
          </Btn>
          <div className="mx-2 h-10 w-px bg-foreground/20" />
          <VolumeControls muted={muted} volume={volume} onMute={toggleMute} onVolume={setVolume} />
          <div className="mx-2 h-10 w-px bg-foreground/20" />
          <ScreenControls aspectLabel={ASPECT_SHORT[aspect]} onAspect={nextAspect} fullscreen={fullscreen} onFullscreen={toggleFullscreen} />
        </div>
        <div className="mt-3 text-lg text-muted-foreground">
          ◀▶ −10 s / +30 s · OK pause · ▼ buttons · C subtitles · M mute · + − volume · Back to exit
        </div>
      </div>
    </div>
  );
}

/** Netflix-style: the next episode, with a countdown, in the corner. */
function NextCard({ label, still, countdown, paused, raised, onPlay, onHide }: {
  label: string; still: string | null; countdown: number; paused: boolean; raised: boolean; onPlay: () => void; onHide: () => void;
}) {
  return (
    <div className={`absolute right-16 z-10 flex w-[34rem] flex-col overflow-hidden rounded-3xl bg-background/90 shadow-2xl transition-all duration-300 ${raised ? "bottom-80" : "bottom-16"}`}>
      {still && <img src={still} alt="" referrerPolicy="no-referrer" className="h-48 w-full object-cover" />}
      <div className="space-y-3 p-6">
        <div className="text-xl font-semibold uppercase tracking-wide text-muted-foreground">Next episode</div>
        <div className="line-clamp-2 text-3xl font-black">{label}</div>
        <div className="flex items-center gap-4 pt-2">
          <button type="button" onClick={(e) => { e.stopPropagation(); onPlay(); }}
            className="relative flex-1 overflow-hidden rounded-2xl bg-primary px-6 py-4 text-2xl font-bold text-primary-foreground">
            <span className="absolute inset-y-0 left-0 bg-foreground/20 transition-[width] duration-1000 ease-linear"
              style={{ width: `${((COUNTDOWN - countdown) / COUNTDOWN) * 100}%` }} />
            <span className="relative">{paused ? "▶ Play now" : `▶ Playing in ${countdown}`}</span>
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); onHide(); }} className="rounded-2xl bg-secondary px-6 py-4 text-2xl font-bold">
            Hide
          </button>
        </div>
        <div className="text-lg text-muted-foreground">OK play now · Back keep watching</div>
      </div>
    </div>
  );
}

/** Play/pause: the button ▼ lands on first. */
function PlayButton({ paused, onClick, icon }: { paused: boolean; onClick: () => void; icon: ReactNode }) {
  return (
    <button
      type="button"
      data-toolbar
      data-play
      aria-label={paused ? "Play" : "Pause"}
      title={paused ? "Play" : "Pause"}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className="tv-focus flex h-16 w-20 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg"
    >
      {icon}
    </button>
  );
}
