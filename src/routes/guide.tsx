import { createFileRoute, Link } from "@tanstack/react-router";
import { ChooseGroups } from "@/components/choose-groups";
import { useEffect, useState } from "react";
import { CategoryColumn, ChannelLogo, usePortrait } from "@/components/tv";
import { CHANNELS, fmtTime, getSchedule, type Channel } from "@/lib/data";
import { focusEl, useFocusWhenLoaded } from "@/lib/spatial-nav";
import { useChannels } from "@/lib/channels";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/guide")({
  head: () => ({
    meta: [
      { title: "KaraTV — TV Guide" },
      { name: "description", content: "What's on now and later across every channel." },
      { property: "og:title", content: "KaraTV — TV Guide" },
      { property: "og:description", content: "What's on now and later across every channel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Guide,
});

const HALF = 30 * 60_000;
const HOURS = 4;

function Guide() {
  const now = useNow();
  const { source, channels, groups, choose } = useChannels();
  if (choose) return <ChooseGroups />;
  if (source === "live") return <LiveGuide now={now} channels={channels} groups={groups} />;
  return (
    <div className="flex h-screen flex-col p-10 portrait:h-full">
      <h1 className="mb-6 text-4xl font-black">TV Guide</h1>
      <GuideGrid now={now} channels={CHANNELS} />
    </div>
  );
}

/** Your channels' guide, one category at a time (OK on a category opens it, as in Channels). */
function LiveGuide({ now, channels, groups }: { now: number; channels: Channel[]; groups: string[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const group = picked && groups.includes(picked) ? picked : (groups[0] ?? "");
  const list = channels.filter((c) => c.group === group);
  const withGuide = list.filter((c) => getSchedule(c, now).length > 0).length;
  useFocusWhenLoaded(groups.length > 0);
  const [goIn, setGoIn] = useState(0);
  useEffect(() => {
    if (!goIn) return;
    const first = document.querySelector<HTMLElement>("[data-content] [data-nav]");
    if (first) focusEl(first);
  }, [goIn]);
  return (
    <div className="flex h-screen portrait:h-full portrait:flex-col">
      <CategoryColumn width="w-80">
        <h1 className="mb-6 px-2 text-4xl font-black">TV Guide</h1>
        {groups.map((g) => (
          <button key={g} data-nav data-group {...(g === group ? { "data-current": "", "data-autofocus": "" } : {})}
            onClick={() => { setPicked(g); setGoIn((n) => n + 1); }}
            className={cn("tv-focus-flat w-full rounded-2xl px-6 py-4 text-left text-2xl font-semibold",
              g === group ? "bg-secondary text-primary" : "text-foreground")}>
            {g}
          </button>
        ))}
      </CategoryColumn>
      <div data-content className="flex min-w-0 flex-1 flex-col p-10 portrait:min-h-0">
        <h1 className="mb-6 text-3xl font-black text-muted-foreground portrait:mb-3 portrait:text-xl">
          TV Guide · <span className="text-foreground">{group}</span>
          <span className="ml-4 text-xl font-semibold portrait:ml-0 portrait:block portrait:text-base">{withGuide} of {list.length} channels have programme info</span>
        </h1>
        <GuideGrid now={now} channels={list} />
      </div>
    </div>
  );
}

/** The next 4 hours, fitted to the screen (no sideways scrolling: ◀▶ move between programmes). */
function GuideGrid({ now, channels }: { now: number; channels: Channel[] }) {
  const start = Math.floor(now / HALF) * HALF;
  // a phone held upright has room for 2 hours
  const hours = usePortrait() ? 2 : HOURS;
  const end = start + hours * 60 * 60_000;
  const slots = Array.from({ length: hours * 2 }, (_, i) => start + i * HALF);
  const pct = (t: number) => ((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100;

  return (
    <div className="no-scrollbar relative flex-1 scroll-pt-16 overflow-x-hidden overflow-y-auto rounded-2xl bg-card/40">
      <div className="sticky top-0 z-20 flex h-14 bg-background">
        <div className="w-64 shrink-0 portrait:w-20" />
        <div className="relative flex-1">
          {slots.map((t) => (
            <div key={t} className="absolute top-0 bottom-0 border-l border-border pl-3 text-2xl font-semibold leading-[3.5rem] text-muted-foreground tabular-nums"
              style={{ left: `${pct(t)}%` }}>
              {fmtTime(t)}
            </div>
          ))}
        </div>
      </div>
      <div className="pointer-events-none absolute top-14 bottom-0 left-64 right-0 z-10 portrait:left-20">
        <div className="absolute top-0 bottom-0 w-1 bg-primary" style={{ left: `${pct(now)}%` }} />
      </div>
      {channels.map((c, ci) => {
        const progs = getSchedule(c, now).filter((p) => p.end > start && p.start < end);
        return (
          <div key={c.id} className="flex h-28 border-t border-border">
            <div className="flex w-64 shrink-0 items-center gap-4 px-4 portrait:w-20 portrait:px-2">
              <ChannelLogo ch={c} size="sm" />
              <span className="truncate text-xl font-bold portrait:hidden">{c.name}</span>
            </div>
            <div className="relative flex-1">
              {progs.length === 0 && (
                <Link to="/watch/$id" params={{ id: c.id }} data-nav
                  className="tv-focus-flat absolute top-2 bottom-2 left-1 flex w-1/2 items-center rounded-xl bg-secondary/30 px-6 text-xl text-muted-foreground" style={{ position: "absolute" }}>
                  No programme info · OK to watch
                </Link>
              )}
              {/* (inline position: the focus style would otherwise make the block full width) */}
              {progs.map((p) => {
                const live = p.start <= now && p.end > now;
                return (
                  <Link key={p.start} to="/watch/$id" params={{ id: c.id }} data-nav
                    {...(live && ci === 0 && channels === CHANNELS ? { "data-autofocus": "" } : {})}
                    className={cn("tv-focus-flat absolute top-2 bottom-2 overflow-hidden rounded-xl px-4 py-3 text-left",
                      live ? "bg-accent" : "bg-secondary/60")}
                    style={{ position: "absolute", left: `calc(${pct(p.start)}% + 0.25rem)`, width: `calc(${pct(p.end) - pct(p.start)}% - 0.5rem)` }}>
                    <div className="truncate text-xl font-bold">{p.title}</div>
                    <div className="truncate text-lg opacity-70 tabular-nums">{fmtTime(p.start)} – {fmtTime(p.end)}</div>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
