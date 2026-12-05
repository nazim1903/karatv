import { isTvApp } from "@/lib/native";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, History, List, Maximize, Star, Minimize, Minus, Plus, RectangleHorizontal, Volume1, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The player's toolbar. Works with a mouse (click) and with a remote: ◀ ▶ move between the
 * buttons (they carry data-toolbar, the player moves the focus), OK presses the one in focus.
 */

export type ControlsProps = {
  channel: boolean;
  onPrev: () => void;
  onNext: () => void;
  muted: boolean;
  volume: number;
  onMute: () => void;
  onVolume: (v: number) => void;
  aspectLabel: string;
  onAspect: () => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  onBack: () => void;
  /** live channels: the channel list, the last channel, favourite */
  onList?: () => void;
  onLast?: () => void;
  lastName?: string;
  favourite?: boolean;
  onFavourite?: () => void;
};

export function Btn({ label, onClick, children, wide }: { label: string; onClick: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <button
      type="button"
      data-toolbar
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className={cn(
        "tv-focus flex h-16 shrink-0 items-center justify-center gap-3 rounded-2xl bg-secondary text-2xl font-semibold shadow-lg hover:bg-accent",
        wide ? "px-6" : "w-16",
      )}
    >
      {children}
    </button>
  );
}

/** Mute, volume − [bar] +, and the level. */
export function VolumeControls(p: { muted: boolean; volume: number; onMute: () => void; onVolume: (v: number) => void }) {
  // on the Fire Stick the TV's own volume (the remote's buttons) is used instead
  if (isTvApp()) return null;
  const level = p.muted ? 0 : p.volume;
  const VolIcon = p.muted || p.volume === 0 ? VolumeX : p.volume < 0.5 ? Volume1 : Volume2;
  return (
    <>
      <Btn label={p.muted ? "Sound on" : "Mute"} onClick={p.onMute}><VolIcon className="h-8 w-8" /></Btn>
      <Btn label="Volume down" onClick={() => p.onVolume(Math.max(0, Math.round((p.volume - 0.1) * 10) / 10))}><Minus className="h-7 w-7" /></Btn>
      {/* the bar itself: click anywhere on it to set the level */}
      <div
        role="slider"
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(level * 100)}
        className="relative h-16 w-40 shrink-0 cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          p.onVolume(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/20">
          <div className="h-full rounded-full bg-primary" style={{ width: `${level * 100}%` }} />
        </div>
      </div>
      <Btn label="Volume up" onClick={() => p.onVolume(Math.min(1, Math.round((p.volume + 0.1) * 10) / 10))}><Plus className="h-7 w-7" /></Btn>
      <span className="w-14 text-2xl tabular-nums text-muted-foreground">{Math.round(level * 100)}</span>
    </>
  );
}

/** Picture size and full screen. */
export function ScreenControls(p: { aspectLabel: string; onAspect: () => void; fullscreen: boolean; onFullscreen: () => void }) {
  return (
    <>
      <Btn label="Picture size" onClick={p.onAspect} wide><RectangleHorizontal className="h-8 w-8" />{p.aspectLabel}</Btn>
      {!isTvApp() && <Btn label={p.fullscreen ? "Exit full screen" : "Full screen"} onClick={p.onFullscreen}>
        {p.fullscreen ? <Minimize className="h-8 w-8" /> : <Maximize className="h-8 w-8" />}
      </Btn>}
    </>
  );
}

export function PlayerControls(p: ControlsProps) {
  return (
    <div className="flex items-center gap-4 portrait:flex-wrap portrait:gap-2">
      <Btn label="Back to the channel list" onClick={p.onBack}><ArrowLeft className="h-8 w-8" /></Btn>
      {p.channel && (
        <>
          {p.onList && <Btn label="Channels (OK)" onClick={p.onList}><List className="h-8 w-8" /></Btn>}
          <Btn label="Previous channel (CH−)" onClick={p.onPrev}><ChevronDown className="h-9 w-9" /></Btn>
          <Btn label="Next channel (CH+)" onClick={p.onNext}><ChevronUp className="h-9 w-9" /></Btn>
          {p.onLast && <Btn label={p.lastName ? `Last channel: ${p.lastName}` : "Last channel"} onClick={p.onLast}><History className="h-8 w-8" /></Btn>}
          {p.onFavourite && (
            <Btn label={p.favourite ? "Remove from favourites" : "Add to favourites"} onClick={p.onFavourite}>
              <Star className={cn("h-8 w-8", p.favourite && "fill-current text-primary")} />
            </Btn>
          )}
        </>
      )}

      {!isTvApp() && (
        <>
          <div className="mx-2 h-10 w-px bg-foreground/20" />
          <VolumeControls muted={p.muted} volume={p.volume} onMute={p.onMute} onVolume={p.onVolume} />
        </>
      )}

      <div className="mx-2 h-10 w-px bg-foreground/20" />

      <ScreenControls aspectLabel={p.aspectLabel} onAspect={p.onAspect} fullscreen={p.fullscreen} onFullscreen={p.onFullscreen} />
    </div>
  );
}
