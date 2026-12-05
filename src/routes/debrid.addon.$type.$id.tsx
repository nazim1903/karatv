import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { VodPoster } from "@/components/tv";
import { addonMeta, givesMeta, useVisibleAddons, type AddonMeta } from "@/lib/addons";
import { useFocusWhenLoaded } from "@/lib/spatial-nav";

type AddonTitleSearch = { addon: string; name?: string; poster?: string };

export const Route = createFileRoute("/debrid/addon/$type/$id")({
  validateSearch: (s: Record<string, unknown>): AddonTitleSearch => ({
    addon: typeof s["addon"] === "string" ? s["addon"] : "",
    ...(typeof s["name"] === "string" ? { name: s["name"] } : {}),
    ...(typeof s["poster"] === "string" ? { poster: s["poster"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "KaraTV — Title" },
      { name: "description", content: "A title from one of your add-ons." },
      { property: "og:title", content: "KaraTV — Title" },
      { property: "og:description", content: "A title from one of your add-ons." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AddonTitle,
});

/** A title from an add-on's own list: its details (when the add-on gives them) and its parts. */
function AddonTitle() {
  const { type, id } = Route.useParams();
  const q = Route.useSearch();
  const router = useRouter();
  const { addons } = useVisibleAddons();
  const addon = addons.find((a) => a.url === q.addon);
  const meta = useQuery({
    queryKey: ["addon-meta", q.addon, type, id],
    enabled: !!addon && givesMeta(addon, type, id),
    queryFn: () => addonMeta(addon as NonNullable<typeof addon>, type, id),
    staleTime: 30 * 60_000,
  });
  const fallback: AddonMeta | null = addon
    ? { addon: addon.url, adult: !!addon.adult, id, type, name: q.name ?? id, poster: q.poster ?? null, background: null, plot: "", videos: [], genres: [] }
    : null;
  const d = meta.data ?? (meta.isPending && addon && givesMeta(addon, type, id) ? null : fallback);
  useFocusWhenLoaded(!!d);

  const back = () => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/debrid" }));
  if (!addon) return <div className="p-16 text-3xl text-muted-foreground">This add-on is hidden or removed. Press Back.</div>;
  if (!d) return <div className="p-16 text-3xl text-muted-foreground">Loading…</div>;

  const sources = (videoId: string, title: string) => ({
    type,
    id: videoId,
    name: d.name,
    title,
    ...(d.poster ? { poster: d.poster } : {}),
  });
  // one video: play it; several (episodes, scenes): list them
  const parts = d.videos.length > 1 ? d.videos : [];
  const single = d.videos[0]?.id ?? d.id;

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
          <div className="mt-4 text-2xl text-muted-foreground">{[d.year, d.genres.slice(0, 4).join(", "), addon.name].filter(Boolean).join(" · ")}</div>
          {d.plot && <p className="mt-6 line-clamp-6 text-3xl leading-relaxed">{d.plot}</p>}
          {!parts.length && (
            <Link to="/sources" search={sources(single, d.name)} data-nav data-autofocus
              className="tv-focus mt-10 inline-block rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
              ▶ Play
            </Link>
          )}
        </div>
      </div>
      {parts.length > 0 && (
        <div className="relative space-y-4 px-16 pb-24">
          {parts.map((v, i) => {
            const label = v.season !== undefined && v.episode !== undefined ? `S${v.season} E${v.episode}` : `${i + 1}`;
            const title = v.title || `Part ${i + 1}`;
            return (
              <Link key={v.id} to="/sources" search={sources(v.id, `${d.name} · ${title}`)} data-nav {...(i === 0 ? { "data-autofocus": "" } : {})}
                className="tv-focus-flat flex items-center gap-6 rounded-2xl bg-card/80 p-4">
                <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-xl bg-secondary">
                  {v.still ? <img src={v.still} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    : <span className="absolute inset-0 grid place-items-center text-2xl font-black">{label}</span>}
                </div>
                <div className="min-w-0 flex-1 truncate text-2xl font-bold">{title}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
