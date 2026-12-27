import { Keyboard } from "@/components/keyboard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ChannelLogo, Poster, VodPoster } from "@/components/tv";
import { TITLES, getNowNext } from "@/lib/data";
import { chosenGroupIds, useChannels, useGroupChoice } from "@/lib/channels";
import { cleanTitle, useAllTitles, useCategories, type FilmItem, type SeriesItem } from "@/lib/vod";
import { useNow } from "@/lib/use-now";

export const Route = createFileRoute("/search")({
  head: () => ({
    meta: [
      { title: "KaraTV — Search" },
      { name: "description", content: "Find channels, films and series with the on-screen keyboard." },
      { property: "og:title", content: "KaraTV — Search" },
      { property: "og:description", content: "Find channels, films and series with the on-screen keyboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Search,
});

/** Capitals and accents don't matter in a search, in any language. */
const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i");

function Search() {
  const [q, setQ] = useState("");
  const now = useNow();
  const { channels, account, source } = useChannels();
  const live = source === "live";
  // films and series: the full lists load the first time you search (a few seconds)
  const searching = live && q.trim().length >= 2;
  const films = useAllTitles(account, "films", searching);
  const series = useAllTitles(account, "series", searching);
  const filmCats = useCategories(account, "films");
  const seriesCats = useCategories(account, "series");
  const filmOn = chosenGroupIds(filmCats.data ?? [], useGroupChoice("films"), "films");
  const seriesOn = chosenGroupIds(seriesCats.data ?? [], useGroupChoice("series"), "series");
  const term = fold(q.trim());
  const has = (s: string | undefined) => fold(s ?? "").includes(term);
  const chans = term ? channels.filter((c) => has(c.name) || has(getNowNext(c, now).now?.title)).slice(0, 60) : [];
  const titles = term && !live ? TITLES.filter((t) => t.title.toLowerCase().includes(term) || t.genre.toLowerCase().includes(term)) : [];
  const vod: (FilmItem | SeriesItem)[] = searching
    ? [
        ...(series.data ?? []).filter((t) => seriesOn.has(t.categoryId) && has(t.name)),
        ...(films.data ?? []).filter((t) => filmOn.has(t.categoryId) && has(t.name)),
      ].slice(0, 40)
    : [];
  const vodLoading = searching && (films.isPending || series.isPending);

  return (
    <div className="flex h-screen gap-12 p-12 portrait:no-scrollbar portrait:h-full portrait:flex-col portrait:gap-2 portrait:overflow-y-auto">
      <div className="w-[34rem] shrink-0 portrait:w-full">
        <h1 className="mb-6 text-4xl font-black">Search</h1>
        <Keyboard value={q} onChange={setQ} />
      </div>
      <div className="no-scrollbar min-w-0 flex-1 overflow-y-auto pt-24 portrait:flex-none portrait:overflow-visible portrait:pt-0">
        {!term && <p className="text-3xl text-muted-foreground">Results appear here as you type.</p>}
        {term && chans.length + titles.length + vod.length === 0 && !vodLoading && <p className="text-3xl text-muted-foreground">Nothing found for “{q}”.</p>}
        {live && term.length === 1 && <p className="mb-6 text-2xl text-muted-foreground">Type one more letter to search films and series too.</p>}
        {chans.length > 0 && <h2 className="mb-4 text-3xl font-bold">Channels</h2>}
        <div className="mb-10 grid grid-cols-2 gap-5 portrait:grid-cols-1 portrait:gap-3">
          {chans.map((c) => (
            <Link key={c.id} to="/watch/$id" params={{ id: c.id }} data-nav className="tv-focus flex items-center gap-5 rounded-2xl bg-card p-4">
              <ChannelLogo ch={c} size="sm" />
              <div className="min-w-0">
                <div className="truncate text-2xl font-bold">{c.name}</div>
                <div className="truncate text-xl text-muted-foreground">{getNowNext(c, now).now?.title ?? c.group}</div>
              </div>
            </Link>
          ))}
        </div>
        {vodLoading && <p className="mb-6 text-2xl text-muted-foreground">Searching films and series…</p>}
        {vod.length > 0 && <h2 className="mb-4 text-3xl font-bold">Films & series</h2>}
        <div className="mb-10 grid grid-cols-5 gap-6 p-2">
          {vod.map((t) => (
            <Link key={`${t.kind}-${t.id}`} to="/movies/$id" params={{ id: `${t.kind === "film" ? "f" : "s"}-${t.id}` }} data-nav className="tv-focus rounded-2xl">
              <VodPoster name={cleanTitle(t.name)} poster={t.poster} />
              <div className="mt-2 line-clamp-2 min-h-[2.5em] text-xl font-semibold leading-tight">{cleanTitle(t.name)}</div>
              <div className="text-lg text-muted-foreground">{t.kind === "film" ? "Film" : "Series"}{t.year ? ` · ${t.year}` : ""}</div>
            </Link>
          ))}
        </div>
        {titles.length > 0 && <h2 className="mb-4 text-3xl font-bold">Films & series</h2>}
        <div className="grid grid-cols-5 gap-6 p-2">
          {titles.map((t) => (
            <Link key={t.id} to="/movies/$id" params={{ id: t.id }} data-nav className="tv-focus rounded-2xl"><Poster t={t} /></Link>
          ))}
        </div>
      </div>
    </div>
  );
}
