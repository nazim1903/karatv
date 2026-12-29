import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useFocusWhenLoaded } from "@/lib/spatial-nav";
import { Progress, VodPoster } from "@/components/tv";
import { useAccount } from "@/lib/channels";
import { cleanTitle, episodeName, useFilmInfo, useSeriesInfo, type Episode } from "@/lib/vod";
import { markWatched, useHistory, type Watched } from "@/lib/history";
import { cn } from "@/lib/utils";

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

/** "✓ Watched" on a picture. */
function WatchedBadge({ big }: { big?: boolean }) {
  return (
    <span className={cn("absolute right-2 top-2 grid place-items-center rounded-full bg-emerald-500 font-black text-white shadow-lg", big ? "h-12 w-12 text-3xl" : "h-9 w-9 text-xl")}>
      ✓
    </span>
  );
}

function Film({ id }: { id: string }) {
  const account = useAccount();
  const info = useFilmInfo(account, id);
  const entry = useHistory().find((w) => w.key === `f-${id}`) ?? null;
  const d = info.data;
  useFocusWhenLoaded(!!d);

  if (!d) return <div className="p-16 text-3xl text-muted-foreground">{info.error ? "This film could not load. Press Back." : "Loading…"}</div>;
  const title = cleanTitle(d.name);
  const subs = { type: "movie" as const, name: title, ...(d.otherName ? { other: d.otherName } : {}), ...(d.year ? { year: d.year } : {}), ...(d.tmdb ? { tmdb: d.tmdb } : {}) };
  const play = { ext: d.ext, title, subs, ...(d.poster ? { poster: d.poster } : {}) };
  const done = !!entry?.done;
  const started = !!entry && !done && !entry.upNext && entry.dur > 0;
  const mark = () => markWatched({ key: `f-${id}`, title, poster: d.poster, ext: d.ext, subs }, !done);
  return (
    <div className="relative min-h-screen">
      <Backdrop src={d.backdrop} />
      <BackButton />
      <div className="relative flex gap-14 p-16 pt-8 portrait:flex-col">
        <div className="relative w-80 shrink-0 portrait:w-44">
          <VodPoster name={title} poster={d.poster} className="w-full shadow-2xl" />
          {done && <WatchedBadge big />}
        </div>
        <div className="max-w-5xl pt-4">
          <h1 className="text-6xl font-black leading-tight">{title}</h1>
          <Facts items={[d.year ? String(d.year) : null, d.genre, d.durationMin ? `${Math.floor(d.durationMin / 60)}h ${d.durationMin % 60}m` : null, d.rating ? `★ ${d.rating.toFixed(1)}` : null]} />
          {d.plot && <p className="mt-8 line-clamp-6 text-3xl leading-relaxed">{d.plot}</p>}
          {d.director && <p className="mt-6 text-2xl text-muted-foreground">Director: {d.director}</p>}
          {d.cast && <p className="mt-2 line-clamp-2 text-2xl text-muted-foreground">Cast: {d.cast}</p>}
          {started && entry && (
            <div className="mt-8 w-[30rem] space-y-2">
              <div className="text-xl text-muted-foreground">{Math.round((entry.pos / entry.dur) * 100)}% watched</div>
              <Progress value={entry.pos / entry.dur} />
            </div>
          )}
          {done && <div className="mt-8 text-2xl font-bold text-emerald-400">✓ Watched</div>}
          <div className="mt-10 flex flex-wrap gap-6 portrait:mt-6 portrait:gap-3">
            <Link to="/play/$id" params={{ id: `f-${id}` }} search={play} data-nav data-autofocus
              className="tv-focus rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
              ▶ {started ? "Resume" : done ? "Watch again" : "Play"}
            </Link>
            {started && (
              <Link to="/play/$id" params={{ id: `f-${id}` }} search={{ ...play, from: 0 }} data-nav
                className="tv-focus rounded-2xl bg-secondary px-12 py-5 text-3xl font-bold">
                Start over
              </Link>
            )}
            <button type="button" data-nav onClick={mark} className="tv-focus rounded-2xl bg-secondary px-12 py-5 text-3xl font-bold">
              {done ? "Mark as not watched" : "Mark as watched"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Where to carry on in a series: the episode you were last in (if you didn't finish it), else the
 * next one you haven't watched after it (or the one waiting as "next"). Episodes ticked by hand
 * don't move your place; with only those, it's the first one after the last ticked. Else episode 1.
 */
function carryOn(episodes: Episode[], entries: Map<string, Watched>): { ep: Episode; resume: boolean } | null {
  const first = episodes[0];
  if (!first) return null;
  const doneAt = (i: number) => !!entries.get(`e-${episodes[i]?.id}`)?.done;
  const unwatchedFrom = (i: number) => {
    for (let j = i; j < episodes.length; j++) if (!doneAt(j)) return episodes[j] as Episode;
    return null;
  };
  let newest = -1;
  let newestAt = 0;
  let lastTicked = -1;
  episodes.forEach((e, i) => {
    const w = entries.get(`e-${e.id}`);
    if (!w) return;
    if (w.marked) lastTicked = i;
    else if (w.at > newestAt) {
      newest = i;
      newestAt = w.at;
    }
  });
  if (newest >= 0) {
    const ep = episodes[newest] as Episode;
    const w = entries.get(`e-${ep.id}`) as Watched;
    if (!w.done) return { ep, resume: !w.upNext };
    const after = unwatchedFrom(newest + 1);
    return { ep: after ?? first, resume: false };
  }
  if (lastTicked >= 0) return { ep: unwatchedFrom(lastTicked + 1) ?? first, resume: false };
  return { ep: first, resume: false };
}

function Series({ id }: { id: string }) {
  const account = useAccount();
  const info = useSeriesInfo(account, id);
  const history = useHistory();
  const d = info.data;
  const entries = new Map(history.filter((w) => w.key.startsWith("e-")).map((w) => [w.key, w]));
  const next = d ? carryOn(d.episodes, entries) : null;
  const [season, setSeason] = useState<number | null>(null);
  const current = season ?? next?.ep.season ?? d?.seasons[0] ?? 1;
  useFocusWhenLoaded(!!d);

  if (!d) return <div className="p-16 text-3xl text-muted-foreground">{info.error ? "This series could not load. Press Back." : "Loading…"}</div>;
  const title = cleanTitle(d.name);
  const episodes = d.episodes.filter((e) => e.season === current);
  const subsOf = (e: Episode) => ({ type: "series" as const, name: title, season: e.season, episode: e.number, ...(d.year ? { year: d.year } : {}), ...(d.tmdb ? { tmdb: d.tmdb } : {}) });
  const playSearch = (e: Episode) => ({
    ext: e.ext,
    title: `${title} · S${e.season} E${e.number}`,
    series: id,
    subs: subsOf(e),
    ...(d.poster ? { poster: d.poster } : {}),
  });
  const mark = (e: Episode, done: boolean) =>
    markWatched({ key: `e-${e.id}`, title: `${title} · S${e.season} E${e.number}`, poster: d.poster, ext: e.ext, seriesId: id, subs: subsOf(e) }, done);
  const seasonDone = (s: number) => d.episodes.filter((e) => e.season === s).every((e) => entries.get(`e-${e.id}`)?.done);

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
          {next && (
            <Link to="/play/$id" params={{ id: `e-${next.ep.id}` }} search={playSearch(next.ep)} data-nav data-autofocus
              className="tv-focus mt-8 inline-block rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
              ▶ {next.resume ? "Resume" : "Play"} S{next.ep.season} E{next.ep.number}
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
                Season {s}{seasonDone(s) ? " ✓" : ""}
              </button>
            ))}
          </div>
        )}
        <div className="space-y-4">
          {episodes.map((e) => {
            const w = entries.get(`e-${e.id}`);
            const done = !!w?.done;
            const started = !!w && !done && !w.upNext && w.dur > 0;
            const isNext = next?.ep.id === e.id;
            return (
              <div key={e.id} className="flex items-stretch gap-4">
                <Link to="/play/$id" params={{ id: `e-${e.id}` }} search={playSearch(e)} data-nav
                  className={cn("tv-focus-flat flex min-w-0 flex-1 items-center gap-6 rounded-2xl p-4", done ? "bg-card/45" : "bg-card/80", isNext && "ring-2 ring-primary/60")}>
                  <div className={cn("relative h-24 w-40 shrink-0 overflow-hidden rounded-xl bg-secondary", done && "opacity-60")}>
                    {e.still && <img src={e.still} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />}
                    <span className="absolute inset-0 grid place-items-center text-3xl font-black text-foreground/80">{e.still ? "" : e.number}</span>
                    {done && <WatchedBadge />}
                  </div>
                  <div className={cn("min-w-0 flex-1 space-y-1", done && "opacity-60")}>
                    <div className="truncate text-2xl font-bold">
                      {e.number}. {episodeName(e)}
                    </div>
                    {e.plot && <div className="line-clamp-1 text-xl opacity-70">{e.plot}</div>}
                    {started && w && <div className="w-80"><Progress value={w.pos / w.dur} /></div>}
                  </div>
                  {done ? (
                    <span className="shrink-0 text-xl font-bold text-emerald-400">✓ Watched</span>
                  ) : isNext || started ? (
                    <span className="shrink-0 text-xl font-bold">{started && w ? `${Math.max(1, Math.round((w.dur - w.pos) / 60))} min left` : "Up next"}</span>
                  ) : (
                    e.durationMin && <span className="shrink-0 text-xl opacity-70">{e.durationMin} min</span>
                  )}
                </Link>
                <button type="button" data-nav onClick={() => mark(e, !done)} aria-label={done ? "Mark as not watched" : "Mark as watched"}
                  className={cn("tv-focus-flat flex w-44 shrink-0 items-center justify-center rounded-2xl text-xl font-bold portrait:w-24 portrait:text-base",
                    done ? "bg-emerald-600/80 text-white" : "bg-card/80")}>
                  {done ? "✓ Watched" : "Mark watched"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
