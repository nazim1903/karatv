import { Captions } from "lucide-react";
import { SettingsCard } from "@/components/settings-card";
import { useEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import { cueAt, langName, loadCues, sameLang, saveSubPrefs, savedSubPrefs, sortedLangs, useSubtitleList, type Cue, type SubPrefs, type SubRef, type SubSize, DEFAULT_LANG_CHOICES, DEFAULT_SUB_LANG, useSubPrefs } from "@/lib/subtitles";
import { cn } from "@/lib/utils";

/**
 * Subtitles for the film/episode player: the list of languages, the chosen file, timing and
 * size. The language you pick is remembered and turned on by itself next time it's there.
 */
export function useSubtitles(ref: SubRef | undefined, video: RefObject<HTMLVideoElement | null>) {
  const list = useSubtitleList(ref);
  const files = list.data ?? [];
  const langs = useMemo(() => sortedLangs(files), [files]);
  const [prefs, setPrefs] = useState(() => (typeof window === "undefined" ? { lang: DEFAULT_SUB_LANG as string | null, size: "m" as SubSize } : savedSubPrefs()));
  // null = off; undefined = not decided yet (use the remembered language once the list is in)
  const [lang, setLang] = useState<string | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const [cues, setCues] = useState<Cue[]>([]);
  const [offset, setOffset] = useState(0);
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // until you pick one here, the default language from Settings
  const active = lang === undefined ? sameLang(langs, prefs.lang) : lang;
  const ofLang = files.filter((f) => f.lang === active);
  const file = ofLang[version % Math.max(1, ofLang.length)];

  useEffect(() => {
    setCues([]);
    setError(null);
    if (!file) return;
    let gone = false;
    setLoading(true);
    loadCues(file.url)
      .then((c) => !gone && setCues(c))
      .catch((e: unknown) => !gone && setError(e instanceof Error ? e.message : "Couldn't load it."))
      .finally(() => !gone && setLoading(false));
    return () => {
      gone = true;
    };
  }, [file?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  // the line on screen, checked 6 times a second
  useEffect(() => {
    if (!cues.length) return setText(null);
    const t = setInterval(() => {
      const v = video.current;
      setText(v ? cueAt(cues, v.currentTime - offset) : null);
    }, 160);
    return () => clearInterval(t);
  }, [cues, offset, video]);

  // a choice here is for this film only; the default is set in Settings
  const choose = (l: string | null) => {
    setLang(l);
    setVersion(0);
    setOffset(0);
  };
  const cycleSize = () => {
    const size: SubSize = prefs.size === "s" ? "m" : prefs.size === "m" ? "l" : "s";
    const p = { ...savedSubPrefs(), size };
    setPrefs(p);
    saveSubPrefs(p);
  };

  return {
    available: !!ref,
    searching: list.isFetching && !list.data,
    langs,
    active,
    versions: ofLang.length,
    version: ofLang.length ? (version % ofLang.length) + 1 : 0,
    nextVersion: () => {
      setVersion((v) => v + 1);
      setOffset(0);
    },
    offset,
    shift: (d: number) => setOffset((o) => Math.round((o + d) * 10) / 10),
    size: prefs.size,
    cycleSize,
    choose,
    text,
    loading,
    error,
  };
}

export type SubtitleState = ReturnType<typeof useSubtitles>;

const SIZES: Record<SubSize, string> = { s: "text-3xl", m: "text-4xl", l: "text-5xl" };
const SIZE_LABELS: Record<SubSize, string> = { s: "Small", m: "Medium", l: "Large" };

const SIZE_CHOICES: SubSize[] = ["s", "m", "l"];

/** Settings: the subtitle language every film starts with, and the text size. */
const MAIN_LANGS = ["rum", "tur", "eng"];

export function SubtitleSettings() {
  const prefs = useSubPrefs();
  const set = (p: Partial<SubPrefs>) => saveSubPrefs({ ...savedSubPrefs(), ...p });
  const others = DEFAULT_LANG_CHOICES.filter((l) => !MAIN_LANGS.includes(l));
  const [more, setMore] = useState(false);
  const otherChosen = !!prefs.lang && others.includes(prefs.lang);
  const panel = "rounded-2xl bg-background/40 p-5 portrait:p-4";
  const row = "flex flex-wrap items-center gap-x-5 gap-y-3";
  const label = "text-base font-semibold uppercase tracking-wider text-muted-foreground";
  return (
    <SettingsCard icon={<Captions />} tone="violet" title="Subtitles" className="col-span-2 portrait:col-span-1"
      hint="Films and episodes start with this language when it's there. Change it for one film in the player (C).">
      <div className="grid grid-cols-[3fr_2fr] gap-6 portrait:grid-cols-1 portrait:gap-4">
        <div className={panel}>
          <div className={row}>
            <div className={label}>Language</div>
            <Segmented>
              {[null, ...MAIN_LANGS].map((l) => (
                <SegButton key={l ?? "off"} on={prefs.lang === l} onClick={() => set({ lang: l })}>{l ? langName(l) : "Off"}</SegButton>
              ))}
              {otherChosen && <SegButton on onClick={() => setMore((m) => !m)}>{langName(prefs.lang as string)}</SegButton>}
            </Segmented>
            <button data-nav onClick={() => setMore((m) => !m)}
              className="tv-focus-flat rounded-xl px-4 py-2 text-lg font-semibold text-muted-foreground">
              {more ? "▴ Fewer languages" : `▾ More languages (${others.length})`}
            </button>
          </div>
          {more && (
            <div className="mt-3 flex flex-wrap gap-2">
              {others.map((l) => (
                <button key={l} data-nav aria-pressed={prefs.lang === l} onClick={() => set({ lang: l })}
                  className={cn("tv-focus-flat rounded-xl px-4 py-2 text-lg font-semibold", prefs.lang === l ? "bg-primary text-primary-foreground" : "bg-secondary/70")}>
                  {langName(l)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={panel}>
          <div className={row}>
            <div className={label}>Text size</div>
            <Segmented>
              {SIZE_CHOICES.map((sz) => (
                <SegButton key={sz} on={prefs.size === sz} onClick={() => set({ size: sz })}>{SIZE_LABELS[sz]}</SegButton>
              ))}
            </Segmented>
          </div>
          <div className="mt-4 grid h-20 place-items-center overflow-hidden rounded-xl bg-black/60">
            <span className={cn("rounded-lg bg-black/65 px-4 py-1 font-semibold text-white", SIZES[prefs.size])}
              style={{ textShadow: "0 2px 4px rgba(0,0,0,0.9)" }}>
              Subtitles look like this
            </span>
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}

/** Buttons joined into one bar, the chosen one lit. */
function Segmented({ children }: { children: ReactNode }) {
  return <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-secondary/60 p-1.5">{children}</div>;
}

function SegButton({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button data-nav aria-pressed={on} onClick={onClick}
      className={cn("tv-focus-flat rounded-xl px-5 py-2.5 text-lg font-bold transition-colors", on ? "bg-primary text-primary-foreground shadow" : "text-foreground/85")}>
      {children}
    </button>
  );
}

/** The subtitle line over the picture; it moves up while the control bar is showing. */
export function SubtitleText({ subs, raised, high }: { subs: SubtitleState; raised: boolean; high?: boolean }) {
  if (!subs.text) return null;
  return (
    <div className={cn("pointer-events-none absolute inset-x-0 z-10 flex justify-center px-24 transition-all duration-300", high ? "bottom-[34rem]" : raised ? "bottom-[22rem]" : "bottom-16")}>
      <div className={cn("whitespace-pre-line rounded-xl bg-black/65 px-5 py-2 text-center font-semibold leading-snug text-white", SIZES[subs.size])}
        style={{ textShadow: "0 2px 4px rgba(0,0,0,0.9)" }}>
        {subs.text}
      </div>
    </div>
  );
}

/** The row of choices shown above the player's buttons (◀ ▶ moves along it like the buttons). */
export function SubtitlePanel({ subs }: { subs: SubtitleState }) {
  const chip = "tv-focus-flat shrink-0 rounded-2xl px-6 py-3 text-2xl font-bold";
  const on = "bg-primary text-primary-foreground";
  const off = "bg-secondary";
  return (
    <div className="pointer-events-auto mt-5 flex flex-wrap items-center gap-3">
      <span className="mr-2 text-2xl font-bold text-muted-foreground">Subtitles</span>
      <button data-toolbar data-sub-current={subs.active === null ? "" : undefined} onClick={() => subs.choose(null)} className={cn(chip, subs.active === null ? on : off)}>Off</button>
      {subs.searching && <span className="text-2xl text-muted-foreground">Looking for subtitles…</span>}
      {!subs.searching && subs.langs.length === 0 && <span className="text-2xl text-muted-foreground">None found for this title.</span>}
      {subs.langs.slice(0, 10).map((l) => (
        <button key={l} data-toolbar data-sub-current={subs.active === l ? "" : undefined} onClick={() => subs.choose(l)} className={cn(chip, subs.active === l ? on : off)}>
          {langName(l)}
        </button>
      ))}
      {subs.active && (
        <>
          <span className="mx-2 h-10 w-px bg-foreground/20" />
          {subs.versions > 1 && (
            <button data-toolbar onClick={subs.nextVersion} className={cn(chip, off)}>Version {subs.version}/{subs.versions}</button>
          )}
          <button data-toolbar onClick={() => subs.shift(-0.5)} className={cn(chip, off)}>Earlier</button>
          <span className="w-20 text-center text-2xl tabular-nums text-muted-foreground">{subs.offset > 0 ? "+" : ""}{subs.offset.toFixed(1)}s</span>
          <button data-toolbar onClick={() => subs.shift(0.5)} className={cn(chip, off)}>Later</button>
          <button data-toolbar onClick={subs.cycleSize} className={cn(chip, off)}>Size: {SIZE_LABELS[subs.size]}</button>
          {subs.loading && <span className="text-2xl text-muted-foreground">Loading…</span>}
          {subs.error && <span className="text-2xl text-destructive">{subs.error}</span>}
        </>
      )}
    </div>
  );
}
