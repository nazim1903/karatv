import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Progress, VodPoster } from "@/components/tv";
import { useCatalogMeta, type CatEpisode, type CatType } from "@/lib/catalog";
import { useFocusWhenLoaded } from "@/lib/spatial-nav";
import { resumeSearch, useContinueWatching } from "@/lib/vod";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/debrid/title/$type/$imdb")({
  head: () => ({
    meta: [
      { title: "KaraTV — Title" },
      { name: "description", content: "A film or series from the catalog." },
      { property: "og:title", content: "KaraTV — Title" },
      { property: "og:description", content: "A film or series from the catalog." },
      { property: "og:type", content: "video.movie" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CatalogTitle,
});


function CatalogTitle() {
  const { type: rawType, imdb } = Route.useParams();
  const type: CatType = rawType === "series" ? "series" : "movie";
  const router = useRouter();
  const meta = useCatalogMeta(type, imdb);
  const progress = useContinueWatching();
  const d = meta.data;
  const [season, setSeason] = useState<number | null>(null);
  useFocusWhenLoaded(!!d);

  const back = () => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/debrid" }));
  if (!d) return <div className="p-16 text-3xl text-muted-foreground">{meta.error ? "This title couldn't load. Press Back." : "Loading…"}</div>;

  const facts = [d.year, d.genres?.slice(0, 3).join(", "), d.runtime, d.rating ? `★ ${d.rating}` : null, type === "series" ? `${d.seasons.length} ${d.seasons.length === 1 ? "season" : "seasons"}` : null].filter(Boolean);
  const sources = (e?: CatEpisode) => ({
    type,
    imdb,
    name: d.name,
    title: e ? `${d.name} · S${e.season} E${e.episode}` : d.name,
    ...(e ? { season: e.season, episode: e.episode } : {}),
    ...(d.year ? { year: d.year } : {}),
    ...(d.poster ? { poster: d.poster } : {}),
  });

  // series: where you were
  const epKey = (e: CatEpisode) => `de-${imdb}:${e.season}:${e.episode}`;
  const last = type === "series" ? progress.find((w) => w.key.startsWith(`de-${imdb}:`) && w.url) : undefined;
  const lastEp = last ? d.episodes.find((e) => epKey(e) === last.key) : undefined;
  const current = season ?? lastEp?.season ?? d.seasons[0] ?? 1;
  const film = type === "movie" ? progress.find((w) => w.key === `dm-${imdb}` && w.url) : undefined;

  return (
    <div className="relative min-h-screen">
      {d.background && (
        <>
          <img src={d.background} alt="" referrerPolicy="no-referrer" className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-30" />
          <div className="pointer-events-none fixed inset-0 bg-linear-to-r from-background via-background/85 to-background/30" />
        </>
      )}
      <button type="button" data-nav onClick={back}
        className="tv-focus relative mx-16 mt-10 inline-flex items-center gap-3 rounded-2xl bg-secondary/90 px-8 py-4 text-2xl font-bold">
        <ArrowLeft className="h-7 w-7" /> Back
      </button>

      <div className="relative flex gap-14 p-16 pt-8 portrait:flex-col">
        <VodPoster name={d.name} poster={d.poster} className="w-80 shrink-0 shadow-2xl portrait:w-44" />
        <div className="min-w-0 max-w-5xl pt-2">
          <h1 className="text-6xl font-black leading-tight">{d.name}</h1>
          <div className="mt-4 text-2xl text-muted-foreground">{facts.join(" · ")}</div>
          {d.plot && <p className="mt-6 line-clamp-5 text-3xl leading-relaxed">{d.plot}</p>}
          {d.director.length > 0 && <p className="mt-6 text-2xl text-muted-foreground">Director: {d.director.join(", ")}</p>}
          {d.cast.length > 0 && <p className="mt-2 line-clamp-1 text-2xl text-muted-foreground">Cast: {d.cast.join(", ")}</p>}

          {film && <div className="mt-8 w-[30rem]"><Progress value={film.pos / film.dur} /></div>}
          <div className="mt-10 flex flex-wrap gap-6 portrait:mt-6 portrait:gap-3">
            {type === "movie" && film && (
              <Link to="/play/$id" params={{ id: film.key }} search={resumeSearch(film)} data-nav data-autofocus
                className="tv-focus rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">▶ Resume</Link>
            )}
            {type === "movie" && (
              <Link to="/sources" search={sources()} data-nav {...(film ? {} : { "data-autofocus": "" })}
                className={cn("tv-focus rounded-2xl px-12 py-5 text-3xl font-bold", film ? "bg-secondary" : "bg-primary text-primary-foreground")}>
                {film ? "Choose source" : "▶ Play"}
              </Link>
            )}
            {type === "series" && last && lastEp && (
              <Link to="/play/$id" params={{ id: last.key }} search={resumeSearch(last)} data-nav data-autofocus
                className="tv-focus rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
                ▶ Resume S{lastEp.season} E{lastEp.episode}
              </Link>
            )}
          </div>
        </div>
      </div>

      {type === "series" && (
        <div className="relative px-16 pb-24">
          {d.seasons.length > 1 && (
            <div className="no-scrollbar mb-6 flex gap-3 overflow-x-auto py-2">
              {d.seasons.map((s) => (
                <button key={s} data-nav onClick={() => setSeason(s)} onFocus={() => setSeason(s)}
                  className={cn("tv-focus-flat shrink-0 rounded-2xl px-8 py-3 text-2xl font-bold", s === current ? "bg-secondary text-primary" : "bg-card/60")}>
                  Season {s}
                </button>
              ))}
            </div>
          )}
          <div className="space-y-4">
            {d.episodes.filter((e) => e.season === current).map((e, i) => {
              const w = progress.find((p) => p.key === epKey(e));
              return (
                <Link key={epKey(e)} to="/sources" search={sources(e)} data-nav {...(!last && i === 0 ? { "data-autofocus": "" } : {})}
                  className="tv-focus-flat flex items-center gap-6 rounded-2xl bg-card/80 p-4">
                  <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-xl bg-secondary">
                    {e.still && <img src={e.still} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />}
                    {!e.still && <span className="absolute inset-0 grid place-items-center text-3xl font-black">{e.episode}</span>}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="truncate text-2xl font-bold">{e.episode}. {e.title || `Episode ${e.episode}`}</div>
                    {e.plot && <div className="line-clamp-1 text-xl opacity-70">{e.plot}</div>}
                    {w && <div className="w-80"><Progress value={w.pos / w.dur} /></div>}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
