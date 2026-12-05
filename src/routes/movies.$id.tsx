import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useFocusWhenLoaded } from "@/lib/spatial-nav";
import { Progress, VodPoster } from "@/components/tv";
import { useAccount } from "@/lib/channels";
import { cleanTitle, useContinueWatching, useFilmInfo, useSeriesInfo, type Episode } from "@/lib/vod";
import { cn } from "@/lib/utils";
import { givesStream, useVisibleAddons } from "@/lib/addons";

export const Route = createFileRoute("/movies/$id")({
  head: () => ({
    meta: [
      { title: "KaraTV — Film or series" },
      { name: "description", content: "Film or series details." },
      { property: "og:title", content: "KaraTV — Film or series" },
      { property: "og:description", content: "Film or series details." },
      { property: "og:type", content: "video.movie" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  errorComponent: () => <div className="p-16 text-3xl">This title couldn't load. Press Back.</div>,
  component: Detail,
});

function Facts({ items }: { items: (string | null | undefined | false)[] }) {
  const shown = items.filter(Boolean) as string[];
  return (
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-2xl text-muted-foreground">
      {shown.map((x, i) => (
        <span key={x}>{i > 0 && <span className="mr-4">·</span>}{x}</span>
      ))}
    </div>
  );
}

function Backdrop({ src }: { src: string | null }) {
  if (!src) return null;
  return (
    <>
      <img src={src} alt="" referrerPolicy="no-referrer" className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-25" />
      <div className="pointer-events-none fixed inset-0 bg-linear-to-r from-background via-background/85 to-background/40" />
    </>
  );
}

/** Back to where you came from (the list, Home or search). */
function BackButton() {
  const router = useRouter();
  return (
    <button type="button" data-nav aria-label="Back"
      onClick={() => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/movies" }))}
      className="tv-focus relative mx-16 mt-10 inline-flex items-center gap-3 rounded-2xl bg-secondary/90 px-8 py-4 text-2xl font-bold">
      <ArrowLeft className="h-7 w-7" /> Back
    </button>
  );
}

function Detail() {
  const { id } = Route.useParams();
  const kind = id.startsWith("s-") ? "series" : "film";
  const realId = id.slice(2);
  return kind === "film" ? <Film id={realId} /> : <Series id={realId} />;
}

function Film({ id }: { id: string }) {
  const account = useAccount();
  const info = useFilmInfo(account, id);
  const watched = useContinueWatching().find((w) => w.key === `f-${id}`) ?? null;
  const hasAddons = useVisibleAddons().addons.some((a) => givesStream(a, "movie", "tt0"));
  const d = info.data;
  useFocusWhenLoaded(!!d);

  if (!d) return <div className="p-16 text-3xl text-muted-foreground">{info.error ? "This film could not load. Press Back." : "Loading…"}</div>;
  const title = cleanTitle(d.name);
  const subs = { type: "movie" as const, name: title, ...(d.otherName ? { other: d.otherName } : {}), ...(d.year ? { year: d.year } : {}), ...(d.tmdb ? { tmdb: d.tmdb } : {}) };
  const play = { ext: d.ext, title, subs, ...(d.poster ? { poster: d.poster } : {}) };
  return (
    <div className="relative min-h-screen">
      <Backdrop src={d.backdrop} />
      <BackButton />
      <div className="relative flex gap-14 p-16 pt-8 portrait:flex-col">
        <VodPoster name={title} poster={d.poster} className="w-80 shrink-0 shadow-2xl portrait:w-44" />
        <div className="max-w-5xl pt-4">
          <h1 className="text-6xl font-black leading-tight">{title}</h1>
          <Facts items={[d.year ? String(d.year) : null, d.genre, d.durationMin ? `${Math.floor(d.durationMin / 60)}h ${d.durationMin % 60}m` : null, d.rating ? `★ ${d.rating.toFixed(1)}` : null]} />
          {d.plot && <p className="mt-8 line-clamp-6 text-3xl leading-relaxed">{d.plot}</p>}
          {d.director && <p className="mt-6 text-2xl text-muted-foreground">Director: {d.director}</p>}
          {d.cast && <p className="mt-2 line-clamp-2 text-2xl text-muted-foreground">Cast: {d.cast}</p>}
          {watched && (
            <div className="mt-8 w-[30rem] space-y-2">
              <div className="text-xl text-muted-foreground">{Math.round((watched.pos / watched.dur) * 100)}% watched</div>
              <Progress value={watched.pos / watched.dur} />
            </div>
          )}
          <div className="mt-10 flex flex-wrap gap-6 portrait:mt-6 portrait:gap-3">
            <Link to="/play/$id" params={{ id: `f-${id}` }} search={play} data-nav data-autofocus
              className="tv-focus rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
              ▶ {watched ? "Resume" : "Play"}
            </Link>
            {watched && (
              <Link to="/play/$id" params={{ id: `f-${id}` }} search={{ ...play, from: 0 }} data-nav
                className="tv-focus rounded-2xl bg-secondary px-12 py-5 text-3xl font-bold">
                Start over
              </Link>
            )}
            {hasAddons && (
              <Link to="/sources" data-nav
                search={{ type: "movie", name: title, title, ...(d.otherName ? { other: d.otherName } : {}), ...(d.year ? { year: d.year } : {}), ...(d.tmdb ? { tmdb: d.tmdb } : {}), ...(d.poster ? { poster: d.poster } : {}) }}
                className="tv-focus rounded-2xl bg-secondary px-12 py-5 text-3xl font-bold">
                Other sources
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Series({ id }: { id: string }) {
  const account = useAccount();
  const info = useSeriesInfo(account, id);
  const progress = useContinueWatching();
  const hasAddons = useVisibleAddons().addons.some((a) => givesStream(a, "series", "tt0:1:1"));
  const d = info.data;
  // open on the season of the last episode watched, else the first
  const lastSeen = progress.find((w) => w.seriesId === id);
  const lastEpisode = d?.episodes.find((e) => `e-${e.id}` === lastSeen?.key);
  const [season, setSeason] = useState<number | null>(null);
  const current = season ?? lastEpisode?.season ?? d?.seasons[0] ?? 1;
  useFocusWhenLoaded(!!d);

  if (!d) return <div className="p-16 text-3xl text-muted-foreground">{info.error ? "This series could not load. Press Back." : "Loading…"}</div>;
  const title = cleanTitle(d.name);
  const episodes = d.episodes.filter((e) => e.season === current);
  const resume = lastEpisode ?? d.episodes[0];
  const playSearch = (e: Episode) => ({
    ext: e.ext,
    title: `${title} · S${e.season} E${e.number}`,
    series: id,
    subs: { type: "series" as const, name: title, season: e.season, episode: e.number, ...(d.year ? { year: d.year } : {}), ...(d.tmdb ? { tmdb: d.tmdb } : {}) },
    ...(d.poster ? { poster: d.poster } : {}),
  });

  return (
    <div className="relative min-h-screen">
      <Backdrop src={d.backdrop} />
      <BackButton />
      <div className="relative flex gap-14 p-16 pt-8 pb-8 portrait:flex-col">
        <VodPoster name={title} poster={d.poster} className="w-72 shrink-0 shadow-2xl portrait:w-44" />
        <div className="max-w-5xl pt-2">
          <h1 className="text-6xl font-black leading-tight">{title}</h1>
          <Facts items={[d.year ? String(d.year) : null, d.genre, `${d.seasons.length} ${d.seasons.length === 1 ? "season" : "seasons"}`, d.rating ? `★ ${d.rating.toFixed(1)}` : null]} />
          {d.plot && <p className="mt-6 line-clamp-4 text-2xl leading-relaxed">{d.plot}</p>}
          {resume && (
            <Link to="/play/$id" params={{ id: `e-${resume.id}` }} search={playSearch(resume)} data-nav data-autofocus
              className="tv-focus mt-8 inline-block rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
              ▶ {lastEpisode ? `Resume S${resume.season} E${resume.number}` : "Play episode 1"}
            </Link>
          )}
        </div>
      </div>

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
          {episodes.map((e) => {
            const w = progress.find((p) => p.key === `e-${e.id}`);
            return (
              <div key={e.id} className="flex items-stretch gap-4">
              <Link to="/play/$id" params={{ id: `e-${e.id}` }} search={playSearch(e)} data-nav
                className="tv-focus-flat flex min-w-0 flex-1 items-center gap-6 rounded-2xl bg-card/80 p-4">
                <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-xl bg-secondary">
                  {e.still && <img src={e.still} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />}
                  <span className="absolute inset-0 grid place-items-center text-3xl font-black text-foreground/80">{e.still ? "" : e.number}</span>
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="truncate text-2xl font-bold">
                    {e.number}. {e.title.replace(/^.*?S\d+\s*E\d+\s*[-–:]?\s*/i, "") || `Episode ${e.number}`}
                  </div>
                  {e.plot && <div className="line-clamp-1 text-xl opacity-70">{e.plot}</div>}
                  {w && <div className="w-80"><Progress value={w.pos / w.dur} /></div>}
                </div>
                {e.durationMin && <span className="shrink-0 text-xl opacity-70">{e.durationMin} min</span>}
              </Link>
              {hasAddons && (
                <Link to="/sources" data-nav
                  search={{ type: "series", name: title, title: `${title} · S${e.season} E${e.number}`, season: e.season, episode: e.number, series: id,
                    ...(d.year ? { year: d.year } : {}), ...(d.tmdb ? { tmdb: d.tmdb } : {}), ...(d.poster ? { poster: d.poster } : {}) }}
                  className="tv-focus-flat flex w-44 shrink-0 items-center justify-center rounded-2xl bg-card/80 text-xl font-bold portrait:w-24 portrait:text-base">
                  Sources
                </Link>
              )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
