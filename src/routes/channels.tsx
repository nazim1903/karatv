import { createFileRoute, Link } from "@tanstack/react-router";
import { ChooseGroups } from "@/components/choose-groups";
import { useEffect, useState } from "react";
import { CategoryColumn, ChannelLogo, Progress, useTouchScreen } from "@/components/tv";
import { fmtTime, getNowNext } from "@/lib/data";
import { useChannels } from "@/lib/channels";
import { FAV_GROUP, toggleFavourite, useFavourites } from "@/lib/live-prefs";
import { focusEl, useFocusWhenLoaded } from "@/lib/spatial-nav";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/channels")({
  validateSearch: (s: Record<string, unknown>): { group?: string; ch?: string } => ({
    ...(typeof s["group"] === "string" ? { group: s["group"] } : {}),
    ...(typeof s["ch"] === "string" ? { ch: s["ch"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "KaraTV — Channels" },
      { name: "description", content: "Browse live channels by group with what's on now." },
      { property: "og:title", content: "KaraTV — Channels" },
      { property: "og:description", content: "Browse live channels by group with what's on now." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Channels,
});

function Channels() {
  const touch = useTouchScreen();
  const { group: initial, ch: cameFrom } = Route.useSearch();
  const { channels, groups, source, loading, error, choose } = useChannels();
  const favIds = useFavourites();
  const favs = favIds.map((id) => channels.find((c) => c.id === id)).filter((c) => c !== undefined);
  // real lists are long (hundreds of channels): no "All", start on the first group
  const live = source === "live";
  const names = [...(favs.length ? [FAV_GROUP] : []), ...(live ? groups : ["All", ...groups])];
  const [picked, setPicked] = useState<string | null>(initial ?? null);
  const group = picked && names.includes(picked) ? picked : (names[0] ?? "All");
  const now = useNow();
  const list = group === FAV_GROUP ? favs : group === "All" ? channels : channels.filter((c) => c.group === group);
  // back from a channel: that channel has the focus; otherwise the group
  const focusChannel = cameFrom && list.some((c) => c.id === cameFrom) ? cameFrom : null;
  useFocusWhenLoaded(list.length > 0);
  // OK on a group: show its channels and go into them (moving up and down the groups loads nothing)
  const [goIn, setGoIn] = useState(0);
  useEffect(() => {
    if (!goIn) return;
    const first = document.querySelector<HTMLElement>("[data-content] [data-nav]");
    if (first) focusEl(first);
  }, [goIn]);

  // Back: from a channel to its group, from the groups to the menu (see __root)

  // ☰ on a channel (or holding it on a phone): add to / remove from favourites
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const toggle = (id: string) => {
      const on = toggleFavourite(id);
      const name = channels.find((c) => c.id === id)?.name ?? "Channel";
      setNote(on ? `★ ${name} added to favourites` : `${name} removed from favourites`);
      setTimeout(() => setNote(null), 2500);
    };
    let keyAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ContextMenu" && e.key !== "Menu") return;
      keyAt = Date.now();
      const id = (document.activeElement as HTMLElement | null)?.dataset["channel"];
      if (!id) return;
      e.preventDefault();
      toggle(id);
    };
    const onHold = (e: MouseEvent) => {
      // only a finger held down: the ☰ key and a mouse's right button send this too
      const kind = (e as MouseEvent & { pointerType?: string }).pointerType;
      if (Date.now() - keyAt < 1500 || (kind !== undefined && kind !== "touch")) return;
      const id = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-channel]")?.dataset["channel"];
      if (!id) return;
      e.preventDefault();
      toggle(id);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("contextmenu", onHold);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("contextmenu", onHold);
    };
  }, [channels]);

  if (choose) return <ChooseGroups />;
  return (
    <div className="relative flex h-screen portrait:h-full portrait:flex-col">
      <CategoryColumn width="w-80">
        <h1 className="mb-6 px-2 text-4xl font-black">Channels</h1>
        {names.map((g) => (
          <button key={g} data-nav data-group {...(g === group ? { "data-current": "" } : {})}
            {...(g === group && !focusChannel ? { "data-autofocus": "" } : {})}
            onClick={() => { setPicked(g); setGoIn((n) => n + 1); }}
            className={cn("tv-focus-flat w-full rounded-2xl px-6 py-4 text-left text-2xl font-semibold",
              g === group ? "bg-secondary text-primary" : "text-foreground")}>
            {g}
          </button>
        ))}
      </CategoryColumn>
      <div data-content className="no-scrollbar flex-1 scroll-py-8 space-y-4 overflow-y-auto p-8 portrait:min-h-0 portrait:space-y-3 portrait:p-4">
        <h1 className="px-2 text-3xl font-black text-muted-foreground">Channels · <span className="text-foreground">{group}</span></h1>
        {loading && <p className="p-4 text-3xl text-muted-foreground">Loading your channels…</p>}
        {error && <p className="p-4 text-3xl text-destructive">{error}</p>}
        {list.map((c) => {
          const nn = getNowNext(c, now);
          const fav = favIds.includes(c.id);
          return (
            <Link key={c.id} to="/watch/$id" params={{ id: c.id }} search={group === FAV_GROUP ? { fav: true } : {}}
              data-nav data-channel={c.id} {...(c.id === focusChannel ? { "data-autofocus": "" } : {})}
              className="tv-focus-flat group flex items-center gap-6 rounded-2xl bg-card p-5 portrait:gap-4 portrait:p-3">
              <span className="w-16 text-right text-2xl font-bold tabular-nums opacity-70 portrait:hidden">{c.number}</span>
              <ChannelLogo ch={c} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-baseline gap-4">
                  <span className="truncate text-2xl font-bold">{c.name}</span>
                  {fav && <span className="text-2xl text-primary group-focus:text-primary-foreground">★</span>}
                  {nn.now && <span className="truncate text-2xl opacity-90">· {nn.now.title}</span>}
                </div>
                {nn.now ? (
                  <>
                    <Progress value={nn.progress} />
                    <div className="truncate text-xl opacity-70">
                      Next {nn.next ? `${fmtTime(nn.next.start)} ${nn.next.title}` : "—"}
                    </div>
                  </>
                ) : (
                  <div className="truncate text-xl opacity-70">{c.group}</div>
                )}
              </div>
            </Link>
          );
        })}
        {list.length > 0 && (
          <p className="px-4 pt-2 text-xl text-muted-foreground">{touch ? "Hold a channel to add it to your favourites (or remove it)" : "☰ adds the channel in focus to your favourites (or removes it)"}</p>
        )}
      </div>
      {note && (
        <div className="pointer-events-none absolute right-12 bottom-12 rounded-2xl portrait:inset-x-4 portrait:right-auto portrait:bottom-4 portrait:text-center bg-background/90 px-8 py-4 text-2xl font-bold shadow-lg">{note}</div>
      )}
    </div>
  );
}
