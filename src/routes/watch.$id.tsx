import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChannelLogo, Progress, useTouchScreen } from "@/components/tv";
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
import { addRecent, FAV_GROUP, toggleFavourite, useFavourites } from "@/lib/live-prefs";
import { focusEl, useBack } from "@/lib/spatial-nav";
import { isFireTv } from "@/lib/native";
import type { Channel } from "@/lib/data";

const LAST = "sofatv-last-channel";

export const Route = createFileRoute("/watch/$id")({
  // fav: opened from the favourites, so CH+/CH− go through the favourites
  validateSearch: (s: Record<string, unknown>): { fav?: boolean } => (s["fav"] === true || s["fav"] === "true" ? { fav: true } : {}),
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
  const touch = useTouchScreen();
  // ▲▼ change channel unless the remote has CH buttons (Fire Stick); known after the page starts
  const [arrowsZap, setArrowsZap] = useState(true);
  useEffect(() => setArrowsZap(!isFireTv()), []);
  const { id } = Route.useParams();
  const { fav } = Route.useSearch();
  const navigate = useNavigate();
  const now = useNow();
  const { channels: all, account, loading } = useChannels();
  const ch = all.find((c) => c.id === id);
  const favIds = useFavourites();
  // CH+/CH− and the channel list stay in the category you came from
  const favChannels = favIds.map((f) => all.find((c) => c.id === f)).filter((c): c is Channel => c !== undefined);
  const inFavs = !!fav && favChannels.some((c) => c.id === id);
  const channels = inFavs ? favChannels : ch ? all.filter((c) => c.group === ch.group) : all;
  const [panel, setPanel] = useState(false);
  const [numberTyped, setNumberTyped] = useState("");
  const numberTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [focusLabel, setFocusLabel] = useState<string | null>(null);
  const [favNote, setFavNote] = useState<string | null>(null);

  // the last channel: the one watched before this one (for the "last channel" button)
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    const before = sessionStorage.getItem(LAST + "-now");
    if (before && before !== id) sessionStorage.setItem(LAST, before);
    sessionStorage.setItem(LAST + "-now", id);
    setLast(sessionStorage.getItem(LAST));
    addRecent(id);
  }, [id]);
  const lastCh = last && last !== id ? all.find((c) => c.id === last) : undefined;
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
  const src = live ? (ch.url ?? liveStreamUrl(account, ch.streamId as number)) : null;
  // the provider's own guide if it has one, else the free TV guide
  const nn = live && epg.data?.length ? nowNextOf(epg.data, now) : ch ? getNowNext(ch, now) : null;

  const show = useCallback(() => {
    setVisible(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setVisible(false);
      setPanel(false);
      // a hidden toolbar keeps no focus: OK then shows it again instead of pressing a hidden button
      if ((document.activeElement as HTMLElement | null)?.dataset["toolbar"] !== undefined) (document.activeElement as HTMLElement).blur();
    }, 8000);
  }, []);

  // leaving goes to the channel's category, with this channel in focus
  const goBack = useCallback(() => {
    const { ch, inFavs } = latest.current;
    void navigate({ to: "/channels", search: { ...(ch ? { group: inFavs ? FAV_GROUP : ch.group, ch: ch.id } : {}) }, replace: true });
  }, [navigate]);
  useBack(
    useCallback(() => {
      if (latest.current.panel) {
        setPanel(false);
        return true;
      }
      goBack();
      return true;
    }, [goBack]),
  );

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
      if (n) open(n.id);
    },
    [],
  );
  const open = useCallback(
    (to: string) => void navigate({ to: "/watch/$id", params: { id: to }, search: latest.current.inFavs ? { fav: true } : {}, replace: true }),
    [navigate],
  );
  const toggleFav = useCallback(() => {
    const { ch } = latest.current;
    if (!ch) return;
    const on = toggleFavourite(ch.id);
    setFavNote(on ? "★ Added to favourites" : "Removed from favourites");
    setTimeout(() => setFavNote(null), 2500);
  }, []);

  const latest = useRef({ ch, channels, visible, videoKind: video.kind, panel, inFavs, all, lastCh });
  latest.current = { ch, channels, visible, videoKind: video.kind, panel, inFavs, all, lastCh };

  // Keys: CH+/CH− (or Page Up/Down) channel; ▲▼ too where the remote has no CH buttons (Mi Box —
  // not the Fire Stick: Fatih uses its channel button and ▲▼ for the toolbar) ·
  // OK the channel list (or the button in focus) · ◀▶ (and ▲▼ on a Fire Stick) move along the toolbar ·
  // ▲▼ move through the channel list when it's open · digits type a
  // channel number · M mute · + / − volume · A or ☰ picture size · F full screen · Back leaves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { videoKind, panel } = latest.current;
      if (e.key === "Escape" || e.key === "Backspace" || e.key === "GoBack" || e.key === "BrowserBack") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const k = e.key;
      const focused = document.activeElement as HTMLElement | null;
      if (/^[0-9]$/.test(k)) {
        // type a channel number: it opens 1.5 s after the last digit
        setNumberTyped((t) => {
          const typed = (t + k).slice(-4);
          if (numberTimer.current) clearTimeout(numberTimer.current);
          numberTimer.current = setTimeout(() => {
            setNumberTyped("");
            const n = latest.current.all.find((c) => c.number === Number(typed));
            if (n) void navigate({ to: "/watch/$id", params: { id: n.id }, replace: true });
          }, 1500);
          return typed;
        });
      } else if (k === "ChannelUp" || k === "PageUp" || (!isFireTv() && !panel && k === "ArrowUp")) zap(1);
      else if (k === "ChannelDown" || k === "PageDown" || (!isFireTv() && !panel && k === "ArrowDown")) zap(-1);
      else if (panel && (k === "ArrowUp" || k === "ArrowDown")) {
        const items = Array.from(document.querySelectorAll<HTMLElement>("[data-panel]"));
        const at = items.indexOf(focused as HTMLElement);
        const next = items[at < 0 ? 0 : Math.min(items.length - 1, Math.max(0, at + (k === "ArrowDown" ? 1 : -1)))];
        if (next) focusEl(next, e.repeat);
      } else if (panel && k === "ArrowLeft") setPanel(false);
      else if (panel && k === "ArrowRight") {
        /* stays in the list */
      }
      else if (panel && k === "Enter") {
        const to = focused?.dataset["panel"];
        setPanel(false);
        if (to && to !== latest.current.ch?.id) open(to);
      } else if (k === "a" || k === "A" || k === "ContextMenu" || k === "Menu") nextAspect();
      else if (k === "f" || k === "F") toggleFullscreen();
      else if (k === "m" || k === "M" || k === "AudioVolumeMute") toggleMute();
      else if (k === "+" || k === "=" || k === "AudioVolumeUp") setVolume(Math.min(1, Math.round((latestVolume.current + 0.1) * 10) / 10));
      else if (k === "-" || k === "_" || k === "AudioVolumeDown") setVolume(Math.max(0, Math.round((latestVolume.current - 0.1) * 10) / 10));
      else if (k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown") {
        // the arrows move around the toolbar (a hidden toolbar just comes back first)
        const buttons = toolbarButtons();
        const at = buttons.indexOf(focused as HTMLElement);
        const step = k === "ArrowRight" || k === "ArrowDown" ? 1 : -1;
        const next = at < 0 || !latest.current.visible ? buttons[at < 0 ? 0 : at] : buttons[Math.min(buttons.length - 1, Math.max(0, at + step))];
        next?.focus();
      } else if (k === "Enter") {
        if (videoKind === "error" && focused?.dataset["toolbar"] === undefined) window.dispatchEvent(new Event("sofatv-retry"));
        else if (focused?.dataset["toolbar"] !== undefined && latest.current.visible) focused.click();
        else if (latest.current.ch) setPanel(true);
        else toolbarButtons()[0]?.focus();
      }
      show();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [show, nextAspect, toggleMute, setVolume, zap, open, navigate]);

  // the label of the toolbar button in focus, shown under the toolbar
  useEffect(() => {
    const on = () => {
      const a = document.activeElement as HTMLElement | null;
      setFocusLabel(a?.dataset["toolbar"] !== undefined ? a.getAttribute("aria-label") : null);
    };
    document.addEventListener("focusin", on);
    return () => document.removeEventListener("focusin", on);
  }, []);

  // keep the info bar up while the channel is starting or has failed
  // (hidden while the channel list is open: the list shows what's on)
  const barShown = !panel && (visible || video.kind !== "playing" || !src);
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
      // a tap on a phone shows the controls (a finger makes no mouse movement)
      onPointerDown={show}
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

      {(favNote || numberTyped) && (
        <div className="pointer-events-none absolute top-12 right-16 rounded-2xl bg-background/85 px-8 py-4 text-4xl font-bold tabular-nums">
          {numberTyped ? <>Channel <span className="text-primary">{numberTyped}</span>_</> : favNote}
        </div>
      )}

      {panel && ch && <ChannelPanel channels={channels} current={ch.id} title={inFavs ? FAV_GROUP : ch.group} now={now}
        onPick={(to) => { setPanel(false); if (to !== ch.id) open(to); }} />}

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
              {video.again ? "Reconnecting to" : "Tuning to"} {ch?.name}…
            </div>
          ) : (
            <div className="max-w-4xl rounded-3xl bg-background/80 px-12 py-8 text-center text-4xl font-semibold">
              {video.message}
              <div className="mt-4 text-2xl text-muted-foreground">OK to try again · {arrowsZap ? "▲▼" : "CH+ CH−"} another channel · Back to leave</div>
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
            {...(ch
              ? {
                  onList: () => setPanel(true),
                  favourite: favIds.includes(ch.id),
                  onFavourite: toggleFav,
                  ...(lastCh ? { onLast: () => open(lastCh.id), lastName: lastCh.name } : {}),
                }
              : {})}
          />
        </div>
        {/* the remote's keys: not on a phone */}
        <div className={`mt-3 text-lg text-muted-foreground ${touch ? "hidden" : ""}`}>
          {focusLabel ? <span className="font-semibold text-foreground">{focusLabel}</span>
            : ch ? (arrowsZap ? "▲▼ channel · OK channel list · ◀▶ for the buttons · Back to the category" : "CH+ CH− channel · OK channel list · arrows for the buttons · Back to the category") : "Arrows for the buttons · OK select · Back to exit"}
        </div>
      </div>
    </div>
  );
}

/** The channel list over the picture (OK while watching): ▲▼ move, OK switches, ◀ or Back closes. */
function ChannelPanel({ channels, current, title, now, onPick }: { channels: Channel[]; current: string; title: string; now: number; onPick: (id: string) => void }) {
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(`[data-panel="${CSS.escape(current)}"]`) ?? document.querySelector<HTMLElement>("[data-panel]");
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "center" });
    }
  }, [current]);
  return (
    <div className="absolute inset-y-0 left-0 flex w-[38rem] flex-col bg-background/92 shadow-2xl portrait:w-full">
      <div className="px-10 pt-10 pb-4">
        <div className="text-xl text-muted-foreground">Channels</div>
        <div className="truncate text-4xl font-black">{title}</div>
      </div>
      <div className="no-scrollbar flex-1 space-y-2 overflow-y-auto px-6 pb-10">
        {channels.map((c) => {
          const nn = getNowNext(c, now);
          return (
            <button key={c.id} type="button" data-panel={c.id} onClick={(e) => { e.stopPropagation(); onPick(c.id); }}
              className={`tv-focus-flat flex w-full items-center gap-4 rounded-2xl px-4 py-3 text-left ${c.id === current ? "bg-secondary" : ""}`}>
              <span className="w-12 text-right text-xl font-bold tabular-nums opacity-70">{c.number}</span>
              <ChannelLogo ch={c} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-2xl font-bold">{c.name}</div>
                {nn.now && <div className="truncate text-lg opacity-75">{nn.now.title}</div>}
              </div>
              {c.id === current && <span className="text-lg font-bold text-primary">▶</span>}
            </button>
          );
        })}
      </div>
      <div className="px-10 pb-8 text-lg text-muted-foreground">▲▼ choose · OK watch · ◀ close</div>
    </div>
  );
}
