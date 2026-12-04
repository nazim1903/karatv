import { createFileRoute, Link } from "@tanstack/react-router";
import { ChannelLogo } from "@/components/tv";
import { CHANNELS, fmtTime, getSchedule } from "@/lib/data";
import { useChannels } from "@/lib/channels";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/guide")({
  head: () => ({
    meta: [
      { title: "SofaTV — TV Guide" },
      { name: "description", content: "What's on now and later across every channel." },
      { property: "og:title", content: "SofaTV — TV Guide" },
      { property: "og:description", content: "What's on now and later across every channel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Guide,
});

const HALF = 30 * 60_000;
const REM_PER_MIN = 0.5; // 30 min = 15rem
const HOURS = 6;

function Guide() {
  const now = useNow();
  const { source } = useChannels();
  if (source === "live") {
    return (
      <div className="p-16">
        <h1 className="mb-6 text-4xl font-black">TV Guide</h1>
        <p className="max-w-4xl text-3xl text-muted-foreground">
          The full guide for your channels comes in a later step. For now, what's on now and next shows in the player.
        </p>
      </div>
    );
  }
  return <SampleGuide now={now} />;
}

function SampleGuide({ now }: { now: number }) {
  const start = Math.floor(now / HALF) * HALF;
  const end = start + HOURS * 60 * 60_000;
  const width = HOURS * 60 * REM_PER_MIN;
  const slots = Array.from({ length: HOURS * 2 }, (_, i) => start + i * HALF);
  const pos = (t: number) => ((Math.min(Math.max(t, start), end) - start) / 60_000) * REM_PER_MIN;

  return (
    <div className="flex h-screen flex-col p-10">
      <h1 className="mb-6 text-4xl font-black">TV Guide</h1>
      <div className="no-scrollbar relative flex-1 scroll-pt-16 scroll-pl-64 overflow-auto rounded-2xl bg-card/40">
        <div className="relative" style={{ width: `${width + 16}rem` }}>
          <div className="sticky top-0 z-20 flex h-14 bg-background">
            <div className="sticky left-0 z-30 w-64 shrink-0 bg-background" />
            {slots.map((s) => (
              <div key={s} className="shrink-0 border-l border-border pl-3 text-2xl font-semibold leading-[3.5rem] text-muted-foreground tabular-nums" style={{ width: "15rem" }}>
                {fmtTime(s)}
              </div>
            ))}
          </div>
          <div className="pointer-events-none absolute top-14 bottom-0 z-10 w-1 bg-primary" style={{ left: `${16 + pos(now)}rem` }} />
          {CHANNELS.map((c, ci) => (
            <div key={c.id} className="flex h-28 border-t border-border">
              <div className="sticky left-0 z-20 flex w-64 shrink-0 items-center gap-4 bg-background px-4">
                <ChannelLogo ch={c} size="sm" />
                <span className="truncate text-xl font-bold">{c.name}</span>
              </div>
              <div className="relative" style={{ width: `${width}rem` }}>
                {getSchedule(c, now).filter((p) => p.end > start && p.start < end).map((p) => {
                  const live = p.start <= now && p.end > now;
                  return (
                    <Link key={p.start} to="/watch/$id" params={{ id: c.id }} data-nav
                      {...(live && ci === 0 ? { "data-autofocus": "" } : {})}
                      className={cn("tv-focus-flat absolute top-2 bottom-2 overflow-hidden rounded-xl px-4 py-3 text-left",
                        live ? "bg-accent" : "bg-secondary/60")}
                      style={{ left: `${pos(p.start) + 0.25}rem`, width: `${pos(p.end) - pos(p.start) - 0.5}rem` }}>
                      <div className="truncate text-xl font-bold">{p.title}</div>
                      <div className="truncate text-lg opacity-70 tabular-nums">{fmtTime(p.start)} – {fmtTime(p.end)}</div>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
