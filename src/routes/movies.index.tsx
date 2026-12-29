import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CategoryColumn, Progress, VodPoster } from "@/components/tv";
import { chosenGroupIds, useAccount, useGroupChoice } from "@/lib/channels";
import { groupLabels } from "@/lib/xtream";
import { cleanTitle, useCategories, useTitlesIn, type VodKind } from "@/lib/vod";
import { resumeSearch, useContinueWatching, type Watched } from "@/lib/history";
import { cn } from "@/lib/utils";
import { focusEl, useFocusWhenLoaded } from "@/lib/spatial-nav";

export const Route = createFileRoute("/movies/")({
  validateSearch: (s: Record<string, unknown>): { tab?: VodKind; cat?: string } => ({
    ...(s["tab"] === "series" || s["tab"] === "films" ? { tab: s["tab"] } : {}),
    ...(typeof s["cat"] === "string" ? { cat: s["cat"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "KaraTV — Films & Series" },
      { name: "description", content: "Browse films and series." },
      { property: "og:title", content: "KaraTV — Films & Series" },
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

/**
 * Where you were: the tab, the category of each tab, and the title you opened, so the menu's
 * "Films & Series" and the remote's Back bring you back there (not to the first category).
 */
const PLACE = "sofatv-movies-place";
type Place = { tab?: VodKind; cat?: Partial<Record<VodKind, string>>; title?: string; shown?: number };
function readPlace(): Place {
  try {
    return (JSON.parse(localStorage.getItem(PLACE) ?? "null") as Place | null) ?? {};
  } catch {
    return {};
  }
}
function savePlace(p: Partial<Place>) {
  try {
    localStorage.setItem(PLACE, JSON.stringify({ ...readPlace(), ...p }));
  } catch {
    /* not kept */
  }
}

function Movies() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const account = useAccount();
  const [place] = useState(() => (typeof window === "undefined" ? {} : readPlace()));
  const tab: VodKind = search.tab ?? place.tab ?? "films";
  const wantCat = search.cat ?? place.cat?.[tab];
  const cats = useCategories(account, tab);
  const choice = useGroupChoice(tab);
  const on = chosenGroupIds(cats.data ?? [], choice, tab);
  const shown = (cats.data ?? []).filter((c) => on.has(c.id));
  const labels = groupLabels(shown.map((c) => c.name));
  const watching = useContinueWatching();
  const started = continueOf(watching, tab);
  const inContinue = started.length > 0 && (wantCat === CONTINUE || wantCat === undefined);
  const cat = inContinue ? null : (shown.find((c) => c.id === wantCat)?.id ?? shown[0]?.id ?? null);
  const titles = useTitlesIn(account, tab, cat);
  // the title you opened last in this category gets the focus again (and stays loaded)
  const backTo = place.title && place.tab === tab && place.cat?.[tab] === (inContinue ? CONTINUE : cat) ? place.title : null;
  const [limit, setLimit] = useState(() => Math.max(PAGE, place.shown ?? 0));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setLimit(PAGE);
  }, [tab, cat, inContinue]);
  useEffect(() => {
    if (!cats.data) return;
    savePlace({ tab, cat: { ...readPlace().cat, [tab]: inContinue ? CONTINUE : (cat ?? undefined) } });
  }, [tab, cat, inContinue, cats.data]);
  const opened = (key: string) => savePlace({ title: key, shown: limit });
  useFocusWhenLoaded(!!backTo && (inContinue || !!titles.data));

  // OK on a category opens it and goes into its titles once they are there
  // (moving up and down the categories loads nothing — that made the Fire Stick slow)
  const [goIn, setGoIn] = useState(false);
  const pick = (id: string) => {
    setGoIn(true);
    void navigate({ search: { tab, cat: id }, replace: true });
  };
  const ready = inContinue || (!!titles.data && !titles.isFetching);
  useEffect(() => {
    if (!goIn || !ready) return;
    const t = setTimeout(() => {
      const first = document.querySelector<HTMLElement>("[data-content] [data-nav]");
      if (first) focusEl(first);
      setGoIn(false);
    }, 50);
    return () => clearTimeout(t);
  }, [goIn, ready, cat, inContinue]);

  const tabs = (
    <div className="mb-6 grid grid-cols-2 gap-3 portrait:[&>button]:px-5 portrait:[&>button]:py-2.5">
      {(["films", "series"] as const).map((k) => (
        <button key={k} data-nav {...(k === tab && !backTo ? { "data-autofocus": "" } : {})}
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
    <div className="flex h-screen portrait:h-full portrait:flex-col">
      <CategoryColumn>
        {tabs}
        {cats.isPending && <p className="px-2 text-2xl text-muted-foreground">Loading…</p>}
        {cats.data?.length === 0 && <p className="px-2 text-2xl text-muted-foreground">Your playlist has no {TAB_LABELS[tab].toLowerCase()}.</p>}
        {!!cats.data?.length && shown.length === 0 && (
          <Link to="/groups" search={{ kind: tab }} data-nav className="tv-focus-flat block rounded-2xl bg-secondary px-6 py-4 text-2xl">
            No groups chosen. Choose groups…
          </Link>
        )}
        {started.length > 0 && (
          <button data-nav data-group {...(inContinue ? { "data-current": "" } : {})} onClick={() => pick(CONTINUE)}
            className={cn("tv-focus-flat w-full rounded-2xl px-6 py-4 text-left text-2xl font-semibold",
              inContinue ? "bg-secondary text-primary" : "text-foreground")}>
            Continue watching
          </button>
        )}
        {shown.map((c) => (
          <button key={c.id} data-nav data-group {...(!inContinue && c.id === cat ? { "data-current": "" } : {})}
            onClick={() => pick(c.id)}
            className={cn("tv-focus-flat w-full rounded-2xl px-6 py-4 text-left text-2xl font-semibold",
              !inContinue && c.id === cat ? "bg-secondary text-primary" : "text-foreground")}>
            {labels.get(c.name)}
          </button>
        ))}
      </CategoryColumn>

      <div data-content className="no-scrollbar flex-1 scroll-py-10 overflow-y-auto p-10 portrait:min-h-0">
        <h1 className="mb-8 text-3xl font-black text-muted-foreground portrait:mb-4 portrait:text-2xl">
          {TAB_LABELS[tab]} · <span className="text-foreground">{inContinue ? "Continue watching" : (labels.get(shown.find((c) => c.id === cat)?.name ?? "") ?? "")}</span>
        </h1>
        {inContinue && (
          <div className="grid grid-cols-6 gap-x-8 gap-y-10">
            {started.map((w) => (
              // a series opens its page (Resume is in focus): the episodes, what you watched and where you are
              <Link key={w.key} {...(w.seriesId
                ? { to: "/movies/$id" as const, params: { id: `s-${w.seriesId}` } }
                : { to: "/play/$id" as const, params: { id: w.key }, search: resumeSearch(w) })}
                onClick={() => opened(w.key)} {...(backTo === w.key ? { "data-autofocus": "" } : {})}
                data-nav className="tv-focus rounded-2xl">
                <VodPoster name={w.title} poster={w.poster} />
                <div className="mt-3 line-clamp-2 min-h-[2.5em] text-2xl font-semibold leading-tight">{w.title}</div>
                {w.upNext || !w.dur ? (
                  <div className="mt-1 mb-2 text-lg font-semibold text-primary">Next episode</div>
                ) : (
                  <>
                    <div className="mt-1 mb-2 text-lg text-muted-foreground">{Math.max(1, Math.round((w.dur - w.pos) / 60))} min left</div>
                    <Progress value={w.pos / w.dur} />
                  </>
                )}
              </Link>
            ))}
          </div>
        )}
        {titles.isPending && cat && <p className="text-3xl text-muted-foreground">Loading…</p>}
        {titles.error && <p className="text-3xl text-destructive">This category could not load. Pick it again to retry.</p>}
        {titles.data && list.length === 0 && <p className="text-3xl text-muted-foreground">Nothing in this category.</p>}
        <div className="grid grid-cols-6 gap-x-8 gap-y-10">
          {list.slice(0, limit).map((t) => (
            <Link key={t.id} to="/movies/$id" params={{ id: `${t.kind === "film" ? "f" : "s"}-${t.id}` }} data-nav className="tv-focus rounded-2xl"
              onClick={() => opened(String(t.id))} {...(backTo === String(t.id) ? { "data-autofocus": "" } : {})}>
              <VodPoster name={cleanTitle(t.name)} poster={t.poster} />
              <div className="mt-3 line-clamp-2 min-h-[2.5em] text-2xl font-semibold leading-tight">{cleanTitle(t.name)}</div>
              <div className="mt-1 text-xl text-muted-foreground">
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

/** Films you started; for each series, the episode to carry on with (useContinueWatching keeps one per series). */
function continueOf(all: Watched[], tab: VodKind): Watched[] {
  return all.filter((w) => w.key.startsWith(tab === "films" ? "f-" : "e-"));
}
