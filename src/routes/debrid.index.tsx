import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Progress, Row, VodPoster } from "@/components/tv";
import { useCatalog, type CatItem, type CatType } from "@/lib/catalog";
import { useAddonCatalog, useVisibleAddons, type Addon, type AddonCatalog } from "@/lib/addons";
import { debridClient, SERVICE_NAMES, useDebrid, useLibrary, type LibraryItem } from "@/lib/debrid";
import { lookUp, parseName, useLook } from "@/lib/debrid-meta";
import { useFocusWhenLoaded } from "@/lib/spatial-nav";
import { removeWatched, resumeSearch, useContinueWatching, type Watched } from "@/lib/vod";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/debrid/")({
  head: () => ({
    meta: [
      { title: "KaraTV — Debrid" },
      { name: "description", content: "New and popular films and series, and your own." },
      { property: "og:title", content: "KaraTV — Debrid" },
      { property: "og:description", content: "New and popular films and series, and your own." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DebridHome,
});

const YEAR = new Date().getFullYear();
/** Debrid / add-on titles in "continue watching": add-on films, add-on episodes, debrid files. */
const isDebridKey = (k: string) => /^(dm|de|dl)-/.test(k);

function DebridHome() {
  const debrid = useDebrid();
  const queryClient = useQueryClient();
  const library = useLibrary(debrid);
  const watching = useContinueWatching().filter((w) => isDebridKey(w.key) && w.url);
  const { addons } = useVisibleAddons();
  // the add-ons' own lists; 18+ ones last
  const addonLists = [...addons]
    .sort((a, b) => Number(!!a.adult) - Number(!!b.adult))
    .flatMap((a) => (a.catalogs ?? []).filter((c) => !c.searchOnly).map((c) => ({ a, c })));
  const [manage, setManage] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const items = [...(library.data ?? [])].sort((a, b) => b.added - a.added);
  const ready = items.filter((t) => t.status === "ready");
  const myFilms = ready.filter((t) => parseName(t.name).kind === "movie");
  const mySeries = ready.filter((t) => parseName(t.name).kind === "series");
  const fetching = items.filter((t) => t.status !== "ready");
  // "Because you like …": the most common genres among your own titles (same lookups as the posters)
  const looks = useQueries({
    queries: ready.map((t) => {
      const p = parseName(t.name);
      return { queryKey: ["debrid-look", p.kind, p.title, p.year], queryFn: () => lookUp(p), staleTime: Infinity, gcTime: Infinity };
    }),
  });
  const count = new Map<string, number>();
  for (const l of looks) for (const g of l.data?.genres ?? []) count.set(g, (count.get(g) ?? 0) + 1);
  const genres = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 2);

  const newFilms = useCatalog("movie", "year", String(YEAR));
  const popularFilms = useCatalog("movie", "top");
  const newSeries = useCatalog("series", "year", String(YEAR));
  const popularSeries = useCatalog("series", "top");
  const forYou1 = useCatalog("movie", "top", genres[0], !!genres[0]);
  const forYou2 = useCatalog("series", "top", genres[1] ?? genres[0], !!genres[0]);
  useFocusWhenLoaded(!!newFilms.data);

  const removeItem = async (t: LibraryItem) => {
    if (!debrid) return;
    try {
      await debridClient(debrid).remove(t.id);
      removeWatched((k) => k.startsWith(`dl-${t.id}-`));
      await queryClient.invalidateQueries({ queryKey: ["debrid-library"] });
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  // the two "clear everything" buttons ask once more before doing it
  const twice = (id: string, run: () => void | Promise<void>) => {
    if (sure !== id) return setSure(id);
    setSure(null);
    void run();
  };
  const clearAll = async () => {
    if (!debrid) return;
    setNote("Removing…");
    const client = debridClient(debrid);
    for (const t of items) await client.remove(t.id).catch(() => undefined);
    removeWatched(isDebridKey);
    await queryClient.invalidateQueries({ queryKey: ["debrid-library"] });
    setNote(null);
  };

  const hero = newFilms.data?.find((t) => t.background) ?? popularFilms.data?.find((t) => t.background);
  const bar = "tv-focus rounded-2xl px-8 py-4 text-2xl font-bold";
  return (
    <div className="pb-16">
      <div className="flex flex-wrap items-center gap-4 px-16 pt-10 portrait:gap-3 portrait:pt-5">
        <h1 className="mr-auto text-4xl font-black">Debrid</h1>
        {manage && (
          <>
            <button data-nav onClick={() => twice("watch", () => removeWatched(isDebridKey))} onBlur={() => setSure(null)} className={cn(bar, "bg-secondary")}>
              {sure === "watch" ? "Press again to clear" : "Clear continue watching"}
            </button>
            {debrid && items.length > 0 && (
              <button data-nav onClick={() => twice("all", clearAll)} onBlur={() => setSure(null)} className={cn(bar, "bg-destructive/80")}>
                {sure === "all" ? `Press again: removes all ${items.length}` : `Remove all from ${SERVICE_NAMES[debrid.service]}`}
              </button>
            )}
          </>
        )}
        <button data-nav onClick={() => { setManage((m) => !m); setSure(null); }} className={cn(bar, manage ? "bg-primary text-primary-foreground" : "bg-secondary")}>
          {manage ? "Done" : "Manage history"}
        </button>
        <Link to="/debrid/search" data-nav className={cn(bar, "bg-secondary")}>⌕ Search</Link>
      </div>
      {manage && <p className="px-16 pt-4 text-2xl text-muted-foreground">Pick any of your titles below to remove it.</p>}
      {note && <p className="px-16 pt-4 text-2xl text-destructive">{note}</p>}

      {!manage && hero && <Hero item={hero} />}

      {watching.length > 0 && (
        <Row title="Continue watching">
          {watching.map((w) => <WatchCard key={w.key} w={w} manage={manage} />)}
        </Row>
      )}
      {myFilms.length > 0 && <Row title="My films">{myFilms.map((t) => <LibraryCard key={t.id} item={t} manage={manage} onRemove={removeItem} />)}</Row>}
      {mySeries.length > 0 && <Row title="My series">{mySeries.map((t) => <LibraryCard key={t.id} item={t} manage={manage} onRemove={removeItem} />)}</Row>}
      {fetching.length > 0 && <Row title="Still fetching">{fetching.map((t) => <LibraryCard key={t.id} item={t} manage={manage} onRemove={removeItem} />)}</Row>}

      {!manage && (
        <>
          <CatRow title={`New films (${YEAR})`} list={newFilms.data} />
          <CatRow title="Popular films" list={popularFilms.data} />
          {genres[0] && <CatRow title={`Because you like ${genres[0]}`} list={forYou1.data} />}
          <CatRow title={`New series (${YEAR})`} list={newSeries.data} />
          <CatRow title="Popular series" list={popularSeries.data} />
          {genres[0] && <CatRow title={`${genres[1] ?? genres[0]} series for you`} list={forYou2.data} />}
          {addonLists.map(({ a, c }) => <AddonRow key={`${a.url}|${c.type}|${c.id}`} addon={a} list={c} />)}
          {!debrid && <p className="px-16 text-2xl text-muted-foreground">Add your debrid account in Settings to play torrents.</p>}
        </>
      )}
    </div>
  );
}

function Hero({ item }: { item: CatItem }) {
  return (
    <section className="relative mx-16 mt-8 mb-6 flex min-h-[28rem] items-end overflow-hidden rounded-3xl bg-card p-12 portrait:min-h-[20rem]">
      {item.background && <img src={item.background} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-linear-to-r from-background via-background/75 to-transparent" />
      <div className="relative max-w-3xl">
        <div className="mb-3 inline-block rounded-full bg-primary px-4 py-1 text-lg font-bold text-primary-foreground">New</div>
        <h2 className="line-clamp-2 text-5xl font-black leading-tight">{item.name}</h2>
        <div className="mt-3 text-2xl text-foreground/80">{[item.year, item.genres?.slice(0, 3).join(", "), item.rating ? `★ ${item.rating}` : null].filter(Boolean).join(" · ")}</div>
        {item.plot && <p className="mt-4 line-clamp-2 text-2xl text-foreground/85">{item.plot}</p>}
        <div className="mt-8 flex gap-5">
          <Link to="/sources" search={{ type: "movie", imdb: item.imdb, name: item.name, title: item.name, ...(item.year ? { year: item.year } : {}), ...(item.poster ? { poster: item.poster } : {}) }}
            data-nav data-autofocus className="tv-focus rounded-2xl bg-primary px-10 py-5 text-2xl font-bold text-primary-foreground">
            ▶ Play
          </Link>
          <Link to="/debrid/title/$type/$imdb" params={{ type: item.type, imdb: item.imdb }} data-nav className="tv-focus rounded-2xl bg-secondary/90 px-10 py-5 text-2xl font-bold">
            More info
          </Link>
        </div>
      </div>
    </section>
  );
}

function CatRow({ title, list }: { title: string; list: CatItem[] | undefined }) {
  if (!list?.length) return null;
  return (
    <Row title={title}>
      {list.slice(0, 20).map((t) => (
        <Link key={t.imdb} to="/debrid/title/$type/$imdb" params={{ type: t.type as CatType, imdb: t.imdb }} data-nav className="tv-focus w-48 shrink-0 rounded-2xl">
          <VodPoster name={t.name} poster={t.poster} />
          <div className="mt-3 line-clamp-2 min-h-[2.5em] text-xl font-semibold leading-tight">{t.name}</div>
          <div className="mt-1 text-lg text-muted-foreground">{[t.year, t.rating ? `★ ${t.rating}` : null].filter(Boolean).join(" · ") || " "}</div>
        </Link>
      ))}
    </Row>
  );
}

/** One of an add-on's own lists ("Popular", "New"…). */
function AddonRow({ addon, list }: { addon: Addon; list: AddonCatalog }) {
  const items = useAddonCatalog(addon, list).data;
  if (!items?.length) return null;
  return (
    <Row title={`${addon.adult ? "18+ · " : ""}${addon.name} · ${list.name}`}>
      {items.slice(0, 30).map((t) => (
        <Link key={t.id} to="/debrid/addon/$type/$id" params={{ type: t.type, id: t.id }}
          search={{ addon: addon.url, name: t.name, ...(t.poster ? { poster: t.poster } : {}) }}
          data-nav className="tv-focus w-48 shrink-0 rounded-2xl">
          <VodPoster name={t.name} poster={t.poster} />
          <div className="mt-3 line-clamp-2 min-h-[2.5em] text-xl font-semibold leading-tight">{t.name}</div>
          <div className="mt-1 text-lg text-muted-foreground">{t.year ?? " "}</div>
        </Link>
      ))}
    </Row>
  );
}

/** In "Manage history" a card becomes a remove button. */
function Removable({ manage, onRemove, children }: { manage: boolean; onRemove: () => void; children: ReactNode }) {
  if (!manage) return <>{children}</>;
  return (
    <button type="button" data-nav onClick={onRemove} className="tv-focus relative w-48 shrink-0 rounded-2xl text-left">
      <div className="pointer-events-none opacity-50">{children}</div>
      <span className="absolute inset-x-3 top-3 rounded-xl bg-destructive px-3 py-2 text-center text-xl font-bold">✕ Remove</span>
    </button>
  );
}

function WatchCard({ w, manage }: { w: Watched; manage: boolean }) {
  const body = (
    <>
      <VodPoster name={w.title} poster={w.poster} />
      <div className="mt-3 line-clamp-2 min-h-[2.5em] text-xl font-semibold leading-tight">{w.title}</div>
      <div className="mt-1 mb-2 text-lg text-muted-foreground">{Math.max(1, Math.round((w.dur - w.pos) / 60))} min left</div>
      <Progress value={w.pos / w.dur} />
    </>
  );
  if (manage) return <Removable manage onRemove={() => removeWatched((k) => k === w.key)}><div>{body}</div></Removable>;
  return (
    <Link to="/play/$id" params={{ id: w.key }} search={resumeSearch(w)}
      data-nav className="tv-focus w-48 shrink-0 rounded-2xl">
      {body}
    </Link>
  );
}

function LibraryCard({ item, manage, onRemove }: { item: LibraryItem; manage: boolean; onRemove: (t: LibraryItem) => void }) {
  const parsed = parseName(item.name);
  const look = useLook(parsed).data;
  const name = look?.name ?? parsed.title;
  const ready = item.status === "ready";
  const body = (
    <>
      <VodPoster name={name} poster={look?.poster ?? null} className={ready ? "" : "opacity-50"} />
      <div className="mt-3 line-clamp-2 min-h-[2.5em] text-xl font-semibold leading-tight">{name}</div>
      <div className="mt-1 text-lg text-muted-foreground">
        {ready
          ? [look?.year ?? parsed.year, parsed.season !== undefined ? `Season ${parsed.season}` : null].filter(Boolean).join(" · ") || " "
          : item.status === "error" ? "Failed" : `Fetching ${Math.round(item.progress)}%`}
      </div>
      {!ready && item.status !== "error" && <div className="mt-2"><Progress value={item.progress / 100} /></div>}
    </>
  );
  if (manage) return <Removable manage onRemove={() => onRemove(item)}><div>{body}</div></Removable>;
  return (
    <Link to="/debrid/$id" params={{ id: item.id }} data-nav className="tv-focus w-48 shrink-0 rounded-2xl">
      {body}
    </Link>
  );
}
