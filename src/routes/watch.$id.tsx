import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChannelLogo, Progress } from "@/components/tv";
import {
  ASPECTS,
  ASPECT_LABELS,
  LiveVideo,
  saveAspect,
  savedAspect,
  saveVolume,
  savedVolume,
  type Aspect,
  type VideoState,
} from "@/components/live-video";
import { PlayerControls } from "@/components/player-controls";
import { enterFullscreen, toggleFullscreen } from "@/lib/fullscreen";
import { fmtTime, getNowNext, titleById } from "@/lib/data";
import { nowNextOf, useChannels, useNowNext } from "@/lib/channels";
import { liveStreamUrl } from "@/lib/xtream";
import { useNow } from "@/lib/use-now";

export const Route = createFileRoute("/watch/$id")({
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
  errorComponent: () => <div className="grid h-screen place-items-center text-3xl">This channel couldn't load. Press Back.</div>,
  component: Player,
});


const ASPECT_SHORT: Record<Aspect, string> = { fit: "Fit", fill: "Fill", stretch: "Stretch", "16:9": "16:9", "4:3": "4:3" };

/** Toolbar buttons in order, and which one has the focus. */
function toolbarButtons() {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-toolbar]"));
}

function Player() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const now = useNow();
  const { channels, account, loading } = useChannels();
  const ch = channels.find((c) => c.id === id);
  const t = titleById(id);
  const [visible, setVisible] = useState(true);
  // picture shape: A on a keyboard, the ☰ menu button on the Fire Stick remote; remembered
  const [aspect, setAspect] = useState<Aspect>("fit");
  const [aspectNote, setAspectNote] = useState(false);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setAspect(savedAspect()), []);
  const nextAspect = useCallback(() => {
    setAspect((a) => {
      const n = ASPECTS[(ASPECTS.indexOf(a) + 1) % ASPECTS.length] ?? "fit";
      saveAspect(n);
      return n;
    });
    setAspectNote(true);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setAspectNote(false), 2000);
  }, []);
  const [video, setVideo] = useState<VideoState>({ kind: "starting" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // sound: remembered between channels and visits
  const [volume, setVolumeState] = useState(1);
  const [muted, setMuted] = useState(false);
  const [soundNote, setSoundNote] = useState<string | null>(null);
  useEffect(() => {
    const v = savedVolume();
    setVolumeState(v.volume);
    setMuted(v.muted);
  }, []);
  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    setMuted(v === 0);
    saveVolume(v, v === 0);
  }, []);
  const toggleMute = useCallback(() => {
    setMuted((m) => {
      // unmuting at volume 0 would still be silent: come back at half volume
      if (m && latestVolume.current === 0) setVolumeState(0.5);
      saveVolume(m && latestVolume.current === 0 ? 0.5 : latestVolume.current, !m);
      return !m;
    });
  }, []);
  const latestVolume = useRef(volume);
  latestVolume.current = volume;

  // full screen state for the toolbar button
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    on();
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const epg = useNowNext(account, ch);

  const live = ch?.streamId !== undefined && account !== null;
  const src = live ? liveStreamUrl(account, ch.streamId as number) : null;
  const nn = live ? nowNextOf(epg.data, now) : ch ? getNowNext(ch, now) : null;

  const show = useCallback(() => {
    setVisible(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setVisible(false);
      // a hidden toolbar keeps no focus: OK then shows it again instead of pressing a hidden button
      if ((document.activeElement as HTMLElement | null)?.dataset["toolbar"] !== undefined) (document.activeElement as HTMLElement).blur();
    }, 6000);
  }, []);

  const goBack = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: "/channels" });
  }, [navigate]);

  // Full screen while watching: on by itself when the player opens (the OK/click that opened it
  // allows that), F or a double-click toggles it, and it ends when the player closes.
  // Esc first leaves full screen (the browser does that), a second Esc goes back.
  useEffect(() => {
    enterFullscreen();
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  // The info bar shows when a channel opens and on each key, then hides after 5 s.
  // (The key handler reads the latest values through a ref, so re-rendering never re-shows it.)
  useEffect(() => {
    show();
  }, [id, show]);

  const zap = useCallback(
    (step: 1 | -1) => {
      const { ch, channels } = latest.current;
      if (!ch || channels.length < 2) return;
      const i = channels.findIndex((c) => c.id === ch.id);
      const n = channels[(i + step + channels.length) % channels.length];
      if (n) void navigate({ to: "/watch/$id", params: { id: n.id }, replace: true });
    },
    [navigate],
  );

  const latest = useRef({ ch, channels, visible, videoKind: video.kind });
  latest.current = { ch, channels, visible, videoKind: video.kind };

  // Keys: ▲▼ channel · ◀▶ move along the toolbar · OK presses the button in focus (or shows the
  // toolbar) · M mute · + / − volume · A or ☰ picture size · F full screen · Back leaves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { videoKind } = latest.current;
      if (e.key === "Escape" || e.key === "Backspace" || e.key === "GoBack" || e.key === "BrowserBack") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const k = e.key;
      if (k === "a" || k === "A" || k === "ContextMenu" || k === "Menu") nextAspect();
      else if (k === "f" || k === "F") toggleFullscreen();
      else if (k === "m" || k === "M" || k === "AudioVolumeMute") toggleMute();
      else if (k === "+" || k === "=" || k === "AudioVolumeUp") setVolume(Math.min(1, Math.round((latestVolume.current + 0.1) * 10) / 10));
      else if (k === "-" || k === "_" || k === "AudioVolumeDown") setVolume(Math.max(0, Math.round((latestVolume.current - 0.1) * 10) / 10));
      else if (k === "ArrowUp" || k === "ChannelUp") zap(1);
      else if (k === "ArrowDown" || k === "ChannelDown") zap(-1);
      else if (k === "ArrowLeft" || k === "ArrowRight") {
        const buttons = toolbarButtons();
        const at = buttons.indexOf(document.activeElement as HTMLElement);
        const next = at < 0 ? buttons[0] : buttons[Math.min(buttons.length - 1, Math.max(0, at + (k === "ArrowRight" ? 1 : -1)))];
        next?.focus();
      } else if (k === "Enter") {
        const focused = document.activeElement as HTMLElement | null;
        if (videoKind === "error" && focused?.dataset["toolbar"] === undefined) window.dispatchEvent(new Event("sofatv-retry"));
        else if (focused?.dataset["toolbar"] !== undefined && latest.current.visible) focused.click();
        else toolbarButtons()[0]?.focus();
      }
      show();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [show, nextAspect, toggleMute, setVolume, zap]);

  // keep the info bar up while the channel is starting or has failed
  const barShown = visible || video.kind !== "playing" || !src;
  const hue = ch?.hue ?? t?.hue ?? 250;

  if (!ch && !t) {
    return (
      <div className="grid h-screen place-items-center text-3xl">
        {loading ? "Loading channels…" : "Channel not found. Press Back."}
      </div>
    );
  }

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden bg-black ${barShown ? "" : "cursor-none"}`}
      onDoubleClick={toggleFullscreen}
      onMouseMove={show}
    >
      {src ? (
        <LiveVideo
          key="video"
          src={src}
          onState={setVideo}
          aspect={aspect}
          volume={volume}
          muted={muted}
          onForcedMute={() => {
            setMuted(true);
            setSoundNote("Sound is off · press M or the speaker button");
            setTimeout(() => setSoundNote(null), 5000);
          }}
        />
      ) : (
        <>
          <div className="absolute inset-0" style={{ animation: "drift 20s ease-in-out infinite",
            background: `radial-gradient(circle at 30% 40%, oklch(0.55 0.2 ${hue}), oklch(0.2 0.06 ${hue + 60}) 60%, oklch(0.1 0.02 265))` }} />
          <div className="absolute inset-x-0 top-24 grid place-items-center">
            <div className="text-center opacity-40">
              <div className="text-[12rem] font-black leading-none">{ch?.short ?? t?.title}</div>
              <div className="mt-4 text-3xl">Sample stream — add your playlist in Settings</div>
            </div>
          </div>
        </>
      )}

      {soundNote && (
        <div className="pointer-events-none absolute top-12 left-16 rounded-2xl bg-background/80 px-8 py-4 text-3xl font-bold">{soundNote}</div>
      )}

      {aspectNote && (
        <div className="pointer-events-none absolute top-12 right-16 rounded-2xl bg-background/80 px-8 py-4 text-3xl font-bold">
          Picture: <span className="text-primary">{ASPECT_LABELS[aspect]}</span>
        </div>
      )}

      {src && video.kind !== "playing" && (
        <div className="absolute inset-x-0 top-1/3 grid place-items-center">
          {video.kind === "starting" ? (
            <div className="flex items-center gap-6 rounded-3xl bg-background/70 px-10 py-6 text-4xl font-semibold">
              <span className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              Tuning to {ch?.name}…
            </div>
          ) : (
            <div className="max-w-4xl rounded-3xl bg-background/80 px-12 py-8 text-center text-4xl font-semibold">
              {video.message}
              <div className="mt-4 text-2xl text-muted-foreground">OK to try again · ▲▼ another channel · Back to leave</div>
            </div>
          )}
        </div>
      )}

      <div className={`pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-background/95 via-background/70 to-transparent px-16 pt-20 pb-8 transition-all duration-300 ${barShown ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0"}`}>
        <div className="flex items-end gap-8">
          {ch && <ChannelLogo ch={ch} size="lg" />}
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-6 text-2xl text-muted-foreground">
              {ch ? <span>{ch.number} · {ch.group}</span> : <span>{t?.kind === "series" ? `Series · ${t.episode ?? "S1 E1"}` : "Film"}</span>}
              <span className="ml-auto text-4xl font-bold text-foreground tabular-nums">{fmtTime(now)}</span>
            </div>
            <div className="truncate text-5xl font-black">{nn?.now?.title ?? ch?.name ?? t?.title}</div>
            {nn?.now && (
              <div className="flex items-center gap-6 text-2xl">
                <span className="tabular-nums">{fmtTime(nn.now.start)}</span>
                <div className="flex-1"><Progress value={nn.progress} /></div>
                <span className="tabular-nums">{fmtTime(nn.now.end)}</span>
              </div>
            )}
            {!nn?.now && ch && live && epg.isFetched && <div className="text-2xl text-muted-foreground">No programme info for this channel</div>}
            {t && <Progress value={t.progress ?? 0.02} />}
            {nn?.next && (
              <div className="text-2xl text-muted-foreground">
                Next <span className="font-bold text-primary">{fmtTime(nn.next.start)}</span> {nn.next.title}
              </div>
            )}
          </div>
        </div>
        <div className={`mt-5 ${barShown ? "pointer-events-auto" : ""}`}>
          <PlayerControls
            channel={!!ch}
            onPrev={() => zap(-1)}
            onNext={() => zap(1)}
            muted={muted}
            volume={volume}
            onMute={toggleMute}
            onVolume={setVolume}
            aspectLabel={ASPECT_SHORT[aspect]}
            onAspect={nextAspect}
            fullscreen={fullscreen}
            onFullscreen={toggleFullscreen}
            onBack={goBack}
          />
        </div>
        <div className="mt-3 text-lg text-muted-foreground">
          {ch ? "▲▼ channel · ◀▶ buttons · OK select · M mute · + − volume · Back to exit" : "◀▶ buttons · OK select · M mute · + − volume · Back to exit"}
        </div>
      </div>
    </div>
  );
}
