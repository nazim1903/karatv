import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ChannelLogo, Progress } from "@/components/tv";
import { CHANNELS, GROUPS, fmtTime, getNowNext } from "@/lib/data";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/channels")({
  validateSearch: (s: Record<string, unknown>): { group?: string } => (typeof s["group"] === "string" ? { group: s["group"] } : {}),
  head: () => ({
    meta: [
      { title: "SofaTV — Channels" },
      { name: "description", content: "Browse live channels by group with what's on now." },
      { property: "og:title", content: "SofaTV — Channels" },
      { property: "og:description", content: "Browse live channels by group with what's on now." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Channels,
});

function Channels() {
  const { group: initial } = Route.useSearch();
  const [group, setGroup] = useState<string>(initial ?? "All");
  const now = useNow();
  const list = group === "All" ? CHANNELS : CHANNELS.filter((c) => c.group === group);

  return (
    <div className="flex h-screen">
      <div className="no-scrollbar w-80 shrink-0 space-y-3 overflow-y-auto border-r border-border p-8">
        <h1 className="mb-6 px-2 text-4xl font-black">Channels</h1>
        {["All", ...GROUPS].map((g) => (
          <button key={g} data-nav {...(g === group ? { "data-autofocus": "" } : {})}
            onFocus={() => setGroup(g)} onClick={() => setGroup(g)}
            className={cn("tv-focus-flat w-full rounded-2xl px-6 py-4 text-left text-2xl font-semibold",
              g === group ? "bg-secondary text-primary" : "text-foreground")}>
            {g}
          </button>
        ))}
      </div>
      <div className="no-scrollbar flex-1 scroll-py-8 space-y-4 overflow-y-auto p-8">
        {list.map((c) => {
          const nn = getNowNext(c, now);
          return (
            <Link key={c.id} to="/watch/$id" params={{ id: c.id }} data-nav
              className="tv-focus-flat group flex items-center gap-6 rounded-2xl bg-card p-5">
              <span className="w-12 text-right text-2xl font-bold tabular-nums opacity-70">{c.number}</span>
              <ChannelLogo ch={c} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-baseline gap-4">
                  <span className="truncate text-2xl font-bold">{c.name}</span>
                  <span className="truncate text-2xl opacity-90">· {nn.now?.title}</span>
                </div>
                <Progress value={nn.progress} />
                <div className="truncate text-xl opacity-70">
                  Next {nn.next ? `${fmtTime(nn.next.start)} ${nn.next.title}` : "—"}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
