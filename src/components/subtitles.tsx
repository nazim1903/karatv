import { useEffect, useMemo, useState, type RefObject } from "react";
import { cueAt, langName, loadCues, saveSubPrefs, savedSubPrefs, sortedLangs, useSubtitleList, type Cue, type SubRef, type SubSize } from "@/lib/subtitles";
import { cn } from "@/lib/utils";

/**
 * Subtitles for the film/episode player: the list of languages, the chosen file, timing and
 * size. The language you pick is remembered and turned on by itself next time it's there.
 */
export function useSubtitles(ref: SubRef | undefined, video: RefObject<HTMLVideoElement | null>) {
  const list = useSubtitleList(ref);
  const files = list.data ?? [];
  const langs = useMemo(() => sortedLangs(files), [files]);
  const [prefs, setPrefs] = useState(() => (typeof window === "undefined" ? { lang: null, size: "m" as SubSize } : savedSubPrefs()));
  // null = off; undefined = not decided yet (use the remembered language once the list is in)
  const [lang, setLang] = useState<string | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const [cues, setCues] = useState<Cue[]>([]);
  const [offset, setOffset] = useState(0);
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = lang === undefined ? (prefs.lang && langs.includes(prefs.lang) ? prefs.lang : null) : lang;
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

  const choose = (l: string | null) => {
    setLang(l);
    setVersion(0);
    setOffset(0);
    const p = { ...prefs, lang: l };
    setPrefs(p);
    saveSubPrefs(p);
  };
  const cycleSize = () => {
    const size: SubSize = prefs.size === "s" ? "m" : prefs.size === "m" ? "l" : "s";
    const p = { ...prefs, size };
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
