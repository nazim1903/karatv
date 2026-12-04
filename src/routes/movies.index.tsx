import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Progress, VodPoster } from "@/components/tv";
import { chosenGroupIds, useAccount, useGroupChoice } from "@/lib/channels";
import { groupLabel } from "@/lib/xtream";
import { cleanTitle, useCategories, resumeSearch, useContinueWatching, useTitlesIn, type VodKind, type Watched } from "@/lib/vod";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/movies/")({
  validateSearch: (s: Record<string, unknown>): { tab?: VodKind; cat?: string } => ({
    ...(s["tab"] === "series" || s["tab"] === "films" ? { tab: s["tab"] } : {}),
    ...(typeof s["cat"] === "string" ? { cat: s["cat"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "SofaTV — Films & Series" },
      { name: "description", content: "Browse films and series." },
      { property: "og:title", content: "SofaTV — Films & Series" },
      { property: "og:description", content: "Browse films and series." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Movies,
});

const TAB_LABELS: Record<VodKind, string> = { films: "Films", series: "Series" };
const PAGE = 48;
/** The left list's own entry for what you started (not a provider category). */
const CONTINUE = "continue";

function Movies() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const account = useAccount();
  const tab: VodKind = search.tab ?? "films";
  const cats = useCategories(account, tab);
  const choice = useGroupChoice(tab);
  const on = chosenGroupIds(cats.data ?? [], choice, tab);
  const shown = (cats.data ?? []).filter((c) => on.has(c.id));
  const watching = useContinueWatching();
  const started = continueOf(watching, tab);
  const inContinue = started.length > 0 && (search.cat === CONTINUE || search.cat === undefined);
  const cat = inContinue ? null : (shown.find((c) => c.id === search.cat)?.id ?? shown[0]?.id ?? null);
  const titles = useTitlesIn(account, tab, cat);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [tab, cat, inContinue]);

  // moving down the category list opens a category only once you pause on it
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pick = (id: string, now = false) => {
    if (pending.current) clearTimeout(pending.current);
    const go = () => void navigate({ search: { tab, cat: id }, replace: true });
    if (now) go();
    else pending.current = setTimeout(go, 350);
  };

  const tabs = (
    <div className="mb-6 grid grid-cols-2 gap-3">
      {(["films", "series"] as const).map((k) => (
        <button key={k} data-nav {...(k === tab ? { "data-autofocus": "" } : {})}
          onClick={() => void navigate({ search: { tab: k }, replace: true })}
          className={cn("tv-focus-flat rounded-2xl py-4 text-2xl font-black", k === tab ? "bg-primary text-primary-foreground" : "bg-secondary")}>
          {TAB_LABELS[k]}
        </button>
      ))}
    </div>
  );

  if (!account) {
    return (
      <div className="p-16">
        <h1 className="mb-6 text-5xl font-black">Films & Series</h1>
        <p className="mb-8 text-3xl text-muted-foreground">Add your playlist link in Settings first.</p>
        <Link to="/settings" data-nav data-autofocus className="tv-focus inline-block rounded-2xl bg-primary px-10 py-5 text-3xl font-bold text-primary-foreground">
          Open Settings
        </Link>
      </div>
    );
  }

  const list = titles.data ?? [];
  return (
    <div className="flex h-screen">
      <div className="no-scrollbar w-96 shrink-0 space-y-3 overflow-y-auto border-r border-border p-8">
        {tabs}
        {cats.isPending && <p className="px-2 text-2xl text-muted-foreground">Loading…</p>}
        {cats.data && shown.length === 0 && (
          <Link to="/groups" search={{ kind: tab }} data-nav className="tv-focus-flat block rounded-2xl bg-secondary px-6 py-4 text-2xl">
            No groups chosen. Choose groups…
          </Link>
        )}
        {started.length > 0 && (
          <button data-nav onFocus={() => pick(CONTINUE)} onClick={() => pick(CONTINUE, true)}
            className={cn("tv-focus-flat w-full rounded-2xl px-6 py-4 text-left text-2xl font-semibold",
              inContinue ? "bg-secondary text-primary" : "text-foreground")}>
            Continue watching
          </button>
        )}
        {shown.map((c) => (
          <button key={c.id} data-nav onFocus={() => pick(c.id)} onClick={() => pick(c.id, true)}
            className={cn("tv-focus-flat w-full rounded-2xl px-6 py-4 text-left text-2xl font-semibold",
              !inContinue && c.id === cat ? "bg-secondary text-primary" : "text-foreground")}>
            {groupLabel(c.name)}
          </button>
        ))}
      </div>

      <div className="no-scrollbar flex-1 scroll-py-10 overflow-y-auto p-10">
        {inContinue && (
          <div className="grid grid-cols-6 gap-8">
            {started.map((w) => (
              <Link key={w.key} to="/play/$id" params={{ id: w.key }}
                search={resumeSearch(w)}
                data-nav className="tv-focus rounded-2xl">
                <VodPoster name={w.title} poster={w.poster} />
                <div className="mt-3 truncate text-xl font-semibold">{w.title}</div>
                <div className="mt-1 mb-2 text-lg text-muted-foreground">{Math.max(1, Math.round((w.dur - w.pos) / 60))} min left</div>
                <Progress value={w.pos / w.dur} />
              </Link>
            ))}
          </div>
        )}
        {titles.isPending && cat && <p className="text-3xl text-muted-foreground">Loading…</p>}
        {titles.error && <p className="text-3xl text-destructive">This category could not load. Pick it again to retry.</p>}
        {titles.data && list.length === 0 && <p className="text-3xl text-muted-foreground">Nothing in this category.</p>}
        <div className="grid grid-cols-6 gap-8">
          {list.slice(0, limit).map((t) => (
            <Link key={t.id} to="/movies/$id" params={{ id: `${t.kind === "film" ? "f" : "s"}-${t.id}` }} data-nav className="tv-focus rounded-2xl">
              <VodPoster name={cleanTitle(t.name)} poster={t.poster} />
              <div className="mt-3 truncate text-xl font-semibold">{cleanTitle(t.name)}</div>
              <div className="text-lg text-muted-foreground">
                {[t.year, t.rating ? `★ ${t.rating.toFixed(1)}` : null].filter(Boolean).join(" · ") || " "}
              </div>
            </Link>
          ))}
        </div>
        {list.length > limit && (
          <button data-nav onClick={() => setLimit((n) => n + PAGE)}
            className="tv-focus mt-10 rounded-2xl bg-secondary px-10 py-5 text-2xl font-bold">
            Show more ({list.length - limit} left)
          </button>
        )}
      </div>
    </div>
  );
}

/** Films: every film you started. Series: the last episode you watched of each series. */
function continueOf(all: Watched[], tab: VodKind): Watched[] {
  // provider films "f-", add-on films "dm-", debrid downloads "dl-"; provider episodes "e-", add-on episodes "de-"
  if (tab === "films") return all.filter((w) => /^(f|dm|dl)-/.test(w.key));
  const seen = new Set<string>();
  return all.filter((w) => {
    if (!/^(e|de)-/.test(w.key)) return false;
    const series = w.seriesId ?? w.key;
    if (seen.has(series)) return false;
    seen.add(series);
    return true;
  });
}
