import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Poster, Progress } from "@/components/tv";
import { TITLES, titleById } from "@/lib/data";

export const Route = createFileRoute("/movies/$id")({
  loader: ({ params }) => {
    const t = titleById(params.id);
    if (!t) throw notFound();
    return { t };
  },
  head: ({ loaderData }) => {
    const title = loaderData ? `${loaderData.t.title} — SofaTV` : "SofaTV";
    const desc = loaderData?.t.description ?? "Film or series details.";
    return {
      meta: [
        { title }, { name: "description", content: desc },
        { property: "og:title", content: title }, { property: "og:description", content: desc },
        { property: "og:type", content: "video.movie" }, { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  errorComponent: () => <div className="p-16 text-3xl">This title couldn't load. Press Back.</div>,
  notFoundComponent: () => <div className="p-16 text-3xl">Title not found. Press Back.</div>,
  component: Detail,
});

function Detail() {
  const { t } = Route.useLoaderData();
  const more = TITLES.filter((x) => x.id !== t.id && x.kind === t.kind).slice(0, 5);
  return (
    <div className="min-h-screen" style={{ background: `linear-gradient(100deg, var(--background) 40%, oklch(0.35 0.12 ${t.hue}))` }}>
      <div className="flex gap-14 p-16">
        <Poster t={t} className="w-80 shrink-0" />
        <div className="max-w-4xl pt-6">
          <h1 className="text-7xl font-black leading-tight">{t.title}</h1>
          <div className="mt-4 flex gap-4 text-2xl text-muted-foreground">
            <span>{t.year}</span><span>·</span><span>{t.genre}</span><span>·</span><span>{t.runtime}</span>
            <span className="rounded-lg border-2 border-muted-foreground px-2 text-xl font-bold">{t.rating}</span>
          </div>
          <p className="mt-8 text-3xl leading-relaxed">{t.description}</p>
          {t.progress !== undefined && (
            <div className="mt-8 w-[30rem] space-y-2">
              <div className="text-xl text-muted-foreground">{t.episode ? `${t.episode} · ` : ""}{Math.round(t.progress * 100)}% watched</div>
              <Progress value={t.progress} />
            </div>
          )}
          <div className="mt-10 flex gap-6">
            <Link to="/watch/$id" params={{ id: t.id }} data-nav data-autofocus className="tv-focus rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
              ▶ {t.progress !== undefined ? "Resume" : "Play"}
            </Link>
            <Link to="/watch/$id" params={{ id: t.id }} data-nav className="tv-focus rounded-2xl bg-secondary px-12 py-5 text-3xl font-bold">
              {t.kind === "series" ? "Episode 1" : "From start"}
            </Link>
          </div>
        </div>
      </div>
      <h2 className="px-16 text-3xl font-bold">More like this</h2>
      <div className="flex gap-8 px-16 py-8">
        {more.map((m) => (
          <Link key={m.id} to="/movies/$id" params={{ id: m.id }} data-nav className="tv-focus w-56 shrink-0 rounded-2xl"><Poster t={m} /></Link>
        ))}
      </div>
    </div>
  );
}
