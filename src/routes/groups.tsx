import { createFileRoute, Link } from "@tanstack/react-router";
import { chosenGroupIds, saveGroups, useAllGroups, useGroupChoice, type GroupInfo, type GroupKind } from "@/lib/channels";
import { COUNTRY_NAMES, groupCountry, groupLabel } from "@/lib/xtream";
import { useCategories } from "@/lib/vod";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/groups")({
  validateSearch: (s: Record<string, unknown>): { kind?: GroupKind } =>
    s["kind"] === "films" || s["kind"] === "series" || s["kind"] === "live" ? { kind: s["kind"] } : {},
  head: () => ({
    meta: [
      { title: "KaraTV — Channel groups" },
      { name: "description", content: "Choose which channel groups to show." },
      { property: "og:title", content: "KaraTV — Channel groups" },
      { property: "og:description", content: "Choose which channel groups to show." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Groups,
});

/** Groups by country, in the provider's order. */
function byCountry(groups: GroupInfo[]): [string, GroupInfo[]][] {
  const map = new Map<string, GroupInfo[]>();
  for (const g of groups) map.set(g.country, [...(map.get(g.country) ?? []), g]);
  return [...map.entries()];
}

const KIND_LABELS: Record<GroupKind, string> = { live: "Live TV", films: "Films", series: "Series" };

function Groups() {
  const { kind = "live" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const live = useAllGroups();
  const account = live.account;
  const vod = useCategories(kind === "live" ? null : account, kind === "series" ? "series" : "films");
  // films and series categories carry no counts (that would mean loading 12,000 titles)
  const groups: GroupInfo[] =
    kind === "live"
      ? live.groups
      : (vod.data ?? []).map((c) => ({ id: c.id, name: c.name, label: groupLabel(c.name), country: groupCountry(c.name), count: -1 }));
  const loading = kind === "live" ? live.loading : vod.isPending;
  const choice = useGroupChoice(kind);
  const on = chosenGroupIds(groups, choice, kind);
  const shownChannels = groups.filter((g) => on.has(g.id)).reduce((n, g) => n + Math.max(0, g.count), 0);

  const set = (ids: string[], value: boolean) => {
    const next = new Set(on);
    for (const id of ids) {
      if (value) next.add(id);
      else next.delete(id);
    }
    saveGroups([...next], kind);
  };

  if (!account) {
    return (
      <div className="p-16">
        <h1 className="mb-6 text-5xl font-black">Channel groups</h1>
        <p className="mb-8 text-3xl text-muted-foreground">Add your playlist link in Settings first.</p>
        <Link to="/settings" data-nav data-autofocus className="tv-focus inline-block rounded-2xl bg-primary px-10 py-5 text-3xl font-bold text-primary-foreground">
          Open Settings
        </Link>
      </div>
    );
  }

  const button = "tv-focus-flat rounded-2xl px-6 py-3 text-2xl font-semibold";
  return (
    <div className="p-16 pb-32">
      <div className="flex items-center gap-8">
        <h1 className="text-5xl font-black">Groups</h1>
        <div className="flex gap-3">
          {(["live", "films", "series"] as const).map((k) => (
            <button key={k} data-nav {...(k === kind ? { "data-autofocus": "" } : {})}
              onClick={() => void navigate({ search: { kind: k }, replace: true })}
              className={cn(button, "px-8", k === kind ? "bg-primary text-primary-foreground" : "bg-secondary")}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-4 mb-10 text-3xl text-muted-foreground">
        {loading
          ? "Loading the groups from your provider…"
          : kind === "live" && on.size === 0
            ? "Choose the groups you want to see. You can change this any time in Settings."
          : kind === "live"
            ? `${on.size} of ${groups.length} groups on · ${shownChannels.toLocaleString("en-GB")} channels shown. Changes apply straight away.`
            : `${on.size} of ${groups.length} ${KIND_LABELS[kind].toLowerCase()} groups on. Changes apply straight away.`}
      </p>
      {groups.length > 1 && (
        <div className="-mt-4 mb-10 flex flex-wrap gap-4">
          {kind === "live" && on.size > 0 && (
            <Link to="/channels" data-nav className={cn(button, "bg-primary text-primary-foreground")}>Done · show my channels</Link>
          )}
          <button data-nav onClick={() => set(groups.map((g) => g.id), true)} className={cn(button, "bg-secondary")}>Turn everything on</button>
          <button data-nav onClick={() => set(groups.map((g) => g.id), false)} className={cn(button, "bg-secondary")}>Turn everything off</button>
        </div>
      )}

      {byCountry(groups).map(([country, list]) => {
        const allOn = list.every((g) => on.has(g.id));
        const noneOn = list.every((g) => !on.has(g.id));
        const channels = list.reduce((n, g) => n + Math.max(0, g.count), 0);
        return (
          <section key={country} className="mb-12">
            <div className="mb-5 flex flex-wrap items-center gap-6 portrait:gap-3">
              <h2 className="text-4xl font-black">
                {COUNTRY_NAMES[country] ?? country}
                <span className="ml-4 text-2xl font-semibold text-muted-foreground">
                  {list.length} {list.length === 1 ? "group" : "groups"}{kind === "live" ? ` · ${channels} ${channels === 1 ? "channel" : "channels"}` : ""}
                </span>
              </h2>
              <div className="ml-auto flex gap-4">
                <button data-nav
                  onClick={() => set(list.map((g) => g.id), true)} className={cn(button, "bg-secondary", allOn && "opacity-40")}>
                  All on
                </button>
                <button data-nav
                  onClick={() => set(list.map((g) => g.id), false)} className={cn(button, "bg-secondary", noneOn && "opacity-40")}>
                  All off
                </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4">
              {list.map((g) => {
                const isOn = on.has(g.id);
                return (
                  <button key={g.id} data-nav onClick={() => set([g.id], !isOn)} aria-pressed={isOn}
                    className={cn("tv-focus-flat flex items-center gap-5 rounded-2xl p-5 text-left",
                      isOn ? "bg-card ring-2 ring-primary/60" : "bg-card/50 text-muted-foreground")}>
                    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl text-2xl font-black",
                      isOn ? "bg-primary text-primary-foreground" : "border-2 border-foreground/30")}>
                      {isOn ? "✓" : ""}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-2xl font-bold">{g.label.replace(/^[A-Z]{2,4} · /, "")}</span>
                      {g.count >= 0 && <span className="block text-xl opacity-70">{g.count} {g.count === 1 ? "channel" : "channels"}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
