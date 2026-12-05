import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Keyboard } from "@/components/keyboard";
import { VodPoster } from "@/components/tv";
import { useCatalogSearch } from "@/lib/catalog";
import { useAddonSearch, useVisibleAddons } from "@/lib/addons";

export const Route = createFileRoute("/debrid/search")({
  head: () => ({
    meta: [
      { title: "KaraTV — Search films and series" },
      { name: "description", content: "Search every film and series." },
      { property: "og:title", content: "KaraTV — Search films and series" },
      { property: "og:description", content: "Search every film and series." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DebridSearch,
});

function DebridSearch() {
  const [q, setQ] = useState("");
  const results = useCatalogSearch(q);
  const list = results.data ?? [];
  const { addons } = useVisibleAddons();
  const fromAddons = useAddonSearch(addons, q).data ?? [];
  const term = q.trim();
  return (
    <div className="flex h-screen gap-12 p-12 portrait:no-scrollbar portrait:h-full portrait:flex-col portrait:gap-2 portrait:overflow-y-auto">
      <div className="w-[34rem] shrink-0 portrait:w-full">
        <h1 className="mb-6 text-4xl font-black">Search films & series</h1>
        <Keyboard value={q} onChange={setQ} />
      </div>
      <div className="no-scrollbar min-w-0 flex-1 overflow-y-auto pt-24 portrait:flex-none portrait:overflow-visible portrait:pt-0">
        {term.length < 2 && <p className="text-3xl text-muted-foreground">Type at least 2 letters. Results come from every film and series, not only your provider.</p>}
        {term.length >= 2 && results.isPending && <p className="text-3xl text-muted-foreground">Searching…</p>}
        {results.data && list.length === 0 && fromAddons.length === 0 && <p className="text-3xl text-muted-foreground">Nothing found for “{q}”.</p>}
        {fromAddons.length > 0 && (
          <>
            <h2 className="mb-4 text-3xl font-bold">From your add-ons</h2>
            <div className="mb-10 grid grid-cols-5 gap-6 p-2">
              {fromAddons.slice(0, 40).map((t) => (
                <Link key={`${t.addon}-${t.id}`} to="/debrid/addon/$type/$id" params={{ type: t.type, id: t.id }}
                  search={{ addon: t.addon, name: t.name, ...(t.poster ? { poster: t.poster } : {}) }} data-nav className="tv-focus rounded-2xl">
                  <VodPoster name={t.name} poster={t.poster} />
                  <div className="mt-2 line-clamp-2 min-h-[2.5em] text-xl font-semibold leading-tight">{t.name}</div>
                  <div className="text-lg text-muted-foreground">{t.adult ? "18+" : t.type === "movie" ? "Film" : "Series"}{t.year ? ` · ${t.year}` : ""}</div>
                </Link>
              ))}
            </div>
          </>
        )}
        {list.length > 0 && fromAddons.length > 0 && <h2 className="mb-4 text-3xl font-bold">All films & series</h2>}
        <div className="grid grid-cols-5 gap-6 p-2">
          {list.map((t) => (
            <Link key={`${t.type}-${t.imdb}`} to="/debrid/title/$type/$imdb" params={{ type: t.type, imdb: t.imdb }} data-nav className="tv-focus rounded-2xl">
              <VodPoster name={t.name} poster={t.poster} />
              <div className="mt-2 line-clamp-2 min-h-[2.5em] text-xl font-semibold leading-tight">{t.name}</div>
              <div className="text-lg text-muted-foreground">{t.type === "movie" ? "Film" : "Series"}{t.year ? ` · ${t.year}` : ""}</div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
