import { useFavourites, useRecent } from "@/lib/live-prefs";
import { ChooseGroups } from "@/components/choose-groups";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChannelLogo, Poster, Progress, Row, useTouchScreen, VodPoster } from "@/components/tv";
import { FAVOURITE_IDS, TITLES, getNowNext } from "@/lib/data";
import { chosenGroupIds, useChannels, useGroupChoice } from "@/lib/channels";
import { groupLabel } from "@/lib/xtream";
import { cleanTitle, useCategories, useTitlesIn } from "@/lib/vod";
import { useNow } from "@/lib/use-now";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "KaraTV — Home" },
      { name: "description", content: "Favourite channels, categories and new films." },
      { property: "og:title", content: "KaraTV — Home" },
      { property: "og:description", content: "Favourite channels, categories and new films." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});

function Home() {
  const now = useNow();
  const touch = useTouchScreen();
  const { channels, groups, source, account, choose } = useChannels();
  const live = source === "live";
  // sample: the design's picks; real: the first channels of the first group (favourites come later)
  const featured = live ? channels[0] : channels[11];
  const fnn = featured ? getNowNext(featured, now) : null;
  // real: what you started, and the newest films of your first film group
  const filmCats = useCategories(account, "films");
  const filmChoice = useGroupChoice("films");
  const firstFilmCat = (filmCats.data ?? []).find((c) => chosenGroupIds(filmCats.data ?? [], filmChoice, "films").has(c.id));
  const newest = useTitlesIn(account, "films", firstFilmCat?.id ?? null).data?.slice(0, 14) ?? [];
  const favIds = useFavourites();
  const recentIds = useRecent();
  const pick = (ids: string[]) => ids.map((id) => channels.find((c) => c.id === id)).filter((c) => c !== undefined);
  const mine = pick(favIds);
  // your favourites; until there are some, the first channels (sample: the design's picks)
  const favs = mine.length ? mine : live ? channels.slice(0, 8) : pick(FAVOURITE_IDS);
  const recent = pick(recentIds);
  const channelCard = (c: (typeof channels)[number], fromFavs: boolean) => {
    const nn = getNowNext(c, now);
    return (
      <Link key={c.id} to="/watch/$id" params={{ id: c.id }} search={fromFavs ? { fav: true } : {}} data-nav
        className="tv-focus flex w-[26rem] shrink-0 items-center gap-5 rounded-2xl bg-card p-5 portrait:w-[24rem] portrait:gap-4 portrait:p-4">
        <ChannelLogo ch={c} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="truncate text-2xl font-bold">{c.name}</div>
          <div className="truncate text-xl text-muted-foreground">{nn.now?.title ?? c.group}</div>
          {nn.now && <Progress value={nn.progress} />}
        </div>
      </Link>
    );
  };

  return (
    <div className="pb-16">
      {choose && <ChooseGroups />}
      {featured && (fnn?.now || live) && (
        <section className="relative mx-16 mt-12 mb-4 flex h-[22rem] items-end overflow-hidden rounded-3xl p-12 portrait:mt-5 portrait:h-auto portrait:p-6"
          style={{ background: `linear-gradient(110deg, oklch(0.25 0.06 ${featured.hue}) 30%, oklch(0.5 0.18 ${featured.hue + 20}))` }}>
          <div className="relative max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-3 rounded-full bg-destructive px-4 py-1 text-lg font-bold">● LIVE on {featured.name}</div>
            <h1 className="text-6xl font-black leading-tight">{fnn?.now?.title ?? featured.name}</h1>
            <p className="mt-3 text-2xl text-foreground/80">{fnn?.now?.description ?? featured.group}</p>
            <Link to="/watch/$id" params={{ id: featured.id }} data-nav data-autofocus
              className="tv-focus mt-8 inline-flex items-center gap-3 rounded-2xl bg-primary px-10 py-5 text-2xl font-bold text-primary-foreground">
              ▶ Watch now
            </Link>
          </div>
        </section>
      )}

      {recent.length > 0 && <Row title="Recently watched">{recent.map((c) => channelCard(c, false))}</Row>}

      {!choose && <Row title={mine.length || !live ? "Favourite channels" : touch ? "Popular channels · hold a channel in Channels to add it to favourites" : "Popular channels · ☰ in Channels adds favourites"}>
        {favs.map((c) => channelCard(c, mine.length > 0))}
      </Row>}

      {!choose && <Row title="Categories">
        {groups.map((g, i) => (
          <Link key={g} to="/channels" search={{ group: g }} data-nav
            className="tv-focus grid h-36 w-72 shrink-0 place-items-center rounded-2xl text-3xl font-extrabold"
            style={{ background: `linear-gradient(135deg, oklch(0.45 0.14 ${i * 50}), oklch(0.28 0.08 ${i * 50 + 40}))` }}>
            {g}
          </Link>
        ))}
      </Row>}

      {live && newest.length > 0 && (
        <Row title={`New in ${firstFilmCat ? groupLabel(firstFilmCat.name) : "films"}`}>
          {newest.map((t) => (
            <Link key={t.id} to="/movies/$id" params={{ id: `f-${t.id}` }} data-nav className="tv-focus w-60 shrink-0 rounded-2xl">
              <VodPoster name={cleanTitle(t.name)} poster={t.poster} />
            </Link>
          ))}
        </Row>
      )}

      {!live && <Row title="Films & series">
        {TITLES.slice(4, 12).map((t) => (
          <Link key={t.id} to="/movies/$id" params={{ id: t.id }} data-nav className="tv-focus w-60 shrink-0 rounded-2xl">
            <Poster t={t} />
          </Link>
        ))}
      </Row>}
    </div>
  );
}
