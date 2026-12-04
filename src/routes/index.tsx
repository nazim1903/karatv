import { createFileRoute, Link } from "@tanstack/react-router";
import { ChannelLogo, Poster, Progress, Row } from "@/components/tv";
import { CHANNELS, FAVOURITE_IDS, GROUPS, TITLES, channelById, getNowNext } from "@/lib/data";
import { useNow } from "@/lib/use-now";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SofaTV — Home" },
      { name: "description", content: "Continue watching, favourite channels and categories." },
      { property: "og:title", content: "SofaTV — Home" },
      { property: "og:description", content: "Continue watching, favourite channels and categories." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});

function Home() {
  const now = useNow();
  const featured = CHANNELS[11];
  const fnn = featured ? getNowNext(featured, now) : null;
  const cont = TITLES.filter((t) => t.progress !== undefined);
  const favs = FAVOURITE_IDS.map(channelById).filter((c) => c !== undefined);

  return (
    <div className="pb-16">
      {featured && fnn?.now && (
        <section className="relative mx-16 mt-12 mb-4 flex h-[22rem] items-end overflow-hidden rounded-3xl p-12"
          style={{ background: `linear-gradient(110deg, oklch(0.25 0.06 ${featured.hue}) 30%, oklch(0.5 0.18 ${featured.hue + 20}))` }}>
          <div className="relative max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-3 rounded-full bg-destructive px-4 py-1 text-lg font-bold">● LIVE on {featured.name}</div>
            <h1 className="text-6xl font-black leading-tight">{fnn.now.title}</h1>
            <p className="mt-3 text-2xl text-foreground/80">{fnn.now.description}</p>
            <Link to="/watch/$id" params={{ id: featured.id }} data-nav data-autofocus
              className="tv-focus mt-8 inline-flex items-center gap-3 rounded-2xl bg-primary px-10 py-5 text-2xl font-bold text-primary-foreground">
              ▶ Watch now
            </Link>
          </div>
        </section>
      )}

      <Row title="Continue watching">
        {cont.map((t) => (
          <Link key={t.id} to="/movies/$id" params={{ id: t.id }} data-nav className="tv-focus w-96 shrink-0 overflow-hidden rounded-2xl bg-card">
            <div className="flex h-52 items-end p-5" style={{ background: `linear-gradient(135deg, oklch(0.6 0.17 ${t.hue}), oklch(0.3 0.1 ${t.hue + 40}))` }}>
              <span className="text-3xl font-extrabold">{t.title}</span>
            </div>
            <div className="space-y-3 p-5">
              <div className="text-xl text-muted-foreground">{t.episode ?? t.runtime}</div>
              <Progress value={t.progress ?? 0} />
            </div>
          </Link>
        ))}
      </Row>

      <Row title="Favourite channels">
        {favs.map((c) => {
          const nn = getNowNext(c, now);
          return (
            <Link key={c.id} to="/watch/$id" params={{ id: c.id }} data-nav className="tv-focus flex w-[26rem] shrink-0 items-center gap-5 rounded-2xl bg-card p-5">
              <ChannelLogo ch={c} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="truncate text-2xl font-bold">{c.name}</div>
                <div className="truncate text-xl text-muted-foreground">{nn.now?.title}</div>
                <Progress value={nn.progress} />
              </div>
            </Link>
          );
        })}
      </Row>

      <Row title="Categories">
        {GROUPS.map((g, i) => (
          <Link key={g} to="/channels" search={{ group: g }} data-nav
            className="tv-focus grid h-36 w-72 shrink-0 place-items-center rounded-2xl text-3xl font-extrabold"
            style={{ background: `linear-gradient(135deg, oklch(0.45 0.14 ${i * 50}), oklch(0.28 0.08 ${i * 50 + 40}))` }}>
            {g}
          </Link>
        ))}
      </Row>

      <Row title="Films & series">
        {TITLES.slice(4, 12).map((t) => (
          <Link key={t.id} to="/movies/$id" params={{ id: t.id }} data-nav className="tv-focus w-60 shrink-0 rounded-2xl">
            <Poster t={t} />
          </Link>
        ))}
      </Row>
    </div>
  );
}
