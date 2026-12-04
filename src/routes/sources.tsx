import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { BUILTIN_TORRENTS, streamId, useImdb, useSources, useVisibleAddons, type Source, type TitleRef } from "@/lib/addons";
import { debridClient, hideFromLibrary, SERVICE_NAMES, useDebrid } from "@/lib/debrid";
import { cn } from "@/lib/utils";

type SourcesSearch = {
  type: string; // "movie" or "series" for IMDb titles; add-ons may use their own kinds
  name: string; // to find the IMDb number
  other?: string; // original title
  year?: number;
  tmdb?: string;
  season?: number;
  episode?: number;
  title: string; // shown, and kept for "continue watching"
  poster?: string;
  series?: string; // the provider's series id, so episodes group with the provider's ones
  imdb?: string; // known already (titles from the catalog): no matching needed
  id?: string; // an add-on's own id (adult add-ons…): asked as it is
};

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : undefined);

export const Route = createFileRoute("/sources")({
  validateSearch: (s: Record<string, unknown>): SourcesSearch => {
    const out: SourcesSearch = { type: typeof s["type"] === "string" && /^[a-z0-9_-]{1,20}$/i.test(s["type"]) ? s["type"] : "movie", name: str(s["name"]) ?? "", title: str(s["title"]) ?? str(s["name"]) ?? "" };
    const other = str(s["other"]), tmdb = str(s["tmdb"]) ?? (typeof s["tmdb"] === "number" ? String(s["tmdb"]) : undefined);
    const year = int(s["year"]), season = int(s["season"]), episode = int(s["episode"]);
    const poster = str(s["poster"]), series = str(s["series"]) ?? (typeof s["series"] === "number" ? String(s["series"]) : undefined);
    return {
      ...out,
      ...(other ? { other } : {}),
      ...(tmdb ? { tmdb } : {}),
      ...(year ? { year } : {}),
      ...(season !== undefined ? { season } : {}),
      ...(episode !== undefined ? { episode } : {}),
      ...(poster ? { poster } : {}),
      ...(series ? { series } : {}),
      ...(typeof s["imdb"] === "string" && /^tt\d+$/.test(s["imdb"]) ? { imdb: s["imdb"] } : {}),
      ...(typeof s["id"] === "string" && s["id"] ? { id: s["id"] } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "KaraTV — Sources" },
      { name: "description", content: "Sources from your add-ons." },
      { property: "og:title", content: "KaraTV — Sources" },
      { property: "og:description", content: "Sources from your add-ons." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Sources,
});

const extOf = (s: string | undefined) => /\.([a-z0-9]{2,4})(?:$|\?)/i.exec(s ?? "")?.[1]?.toLowerCase() ?? "mp4";

function Sources() {
  const q = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const { addons } = useVisibleAddons();
  const debrid = useDebrid();
  const ref: TitleRef = {
    type: q.type === "series" ? "series" : "movie",
    name: q.name,
    ...(q.year ? { year: q.year } : {}),
    ...(q.tmdb ? { tmdb: q.tmdb } : {}),
    ...(q.season !== undefined ? { season: q.season } : {}),
    ...(q.episode !== undefined ? { episode: q.episode } : {}),
  };
  const matched = useImdb(q.name && !q.imdb && !q.id ? ref : null, q.other);
  const imdb = q.imdb ? { data: q.imdb, isPending: false, isSuccess: true } : matched;
  const sid = q.id ?? (imdb.data ? streamId(imdb.data, ref) : null);
  const mine = useSources(addons, sid, q.type);
  // the built-in torrent search is only a backup: used when your add-ons have nothing for this title
  const needBackup = !!debrid && !!sid && mine.waiting === 0 && mine.sources.length === 0;
  const backup = useSources(needBackup ? [BUILTIN_TORRENTS] : [], sid, q.type);
  const found = needBackup ? backup : mine;
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const back = () => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/movies" }));

  const play = async (s: Source, i: number) => {
    setMessage(null);
    const key = `${q.type === "series" ? "de" : "dm"}-${sid}`;
    // a source from an 18+ add-on stays out of "continue watching" while adult content is hidden
    const adult = s.adult === true;
    // subtitles by IMDb number (add-ons' own ids have none)
    const imdbId = imdb.data && /^tt\d+$/.test(imdb.data) ? imdb.data : null;
    const subs = imdbId && !adult
      ? { type: q.type === "series" ? ("series" as const) : ("movie" as const), imdb: imdbId, ...(q.season !== undefined ? { season: q.season } : {}), ...(q.episode !== undefined ? { episode: q.episode } : {}) }
      : null;
    const go = (url: string, file?: string) =>
      void navigate({
        to: "/play/$id",
        params: { id: key },
        search: { ext: extOf(file ?? s.fileName ?? url), title: q.title, url, ...(subs ? { subs } : {}), ...(q.poster ? { poster: q.poster } : {}), ...(q.series ? { series: q.series } : {}), ...(adult ? { adult: true } : {}) },
      });
    if (s.url) return go(s.url);
    if (!s.infoHash) return;
    if (!debrid) {
      setMessage("This source is a torrent: add your debrid account in Settings to play it.");
      return;
    }
    setBusy(i);
    try {
      const r = await debridClient(debrid).resolveTorrent(s.infoHash, s.fileIdx, s.fileName);
      // 18+: keep it off the Debrid page's lists as well
      if (adult) hideFromLibrary(r.libraryId);
      if (r.ready) go(r.url, r.name);
      else
        setMessage(
          `${SERVICE_NAMES[debrid.service]} doesn't have this one ready yet (${Math.round(r.progress)}% fetched). It keeps fetching it: ${adult ? "try this source again later" : "find it later under Debrid in the menu"}, or pick another source now.`,
        );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const list = found.sources;
  return (
    <div className="min-h-screen p-16 pt-10">
      <button type="button" data-nav onClick={back} className="tv-focus mb-8 inline-flex items-center gap-3 rounded-2xl bg-secondary px-8 py-4 text-2xl font-bold">
        <ArrowLeft className="h-7 w-7" /> Back
      </button>
      <h1 className="text-5xl font-black">{q.title}</h1>
      <p className="mt-3 text-2xl text-muted-foreground">
        {debrid ? "Sources" : "Sources from your add-ons"}
        {debrid ? ` · torrents play through ${SERVICE_NAMES[debrid.service]}` : " · add a debrid account in Settings to play torrents"}
      </p>

      {message && <div className="mt-8 max-w-5xl rounded-2xl bg-destructive/20 px-8 py-5 text-2xl">{message}</div>}

      <div className="mt-10 max-w-6xl space-y-4">
        {addons.length === 0 && !debrid && (
          <div className="space-y-6 text-3xl text-muted-foreground">
            <p>Add your debrid account (or an add-on) in Settings, then come back.</p>
            <Link to="/settings" data-nav data-autofocus className="tv-focus inline-block rounded-2xl bg-primary px-10 py-5 font-bold text-primary-foreground">
              Open Settings
            </Link>
          </div>
        )}
        {(addons.length > 0 || debrid) && !q.id && imdb.isPending && <p className="text-3xl text-muted-foreground">Finding this title…</p>}
        {(addons.length > 0 || debrid) && !q.id && imdb.isSuccess && !imdb.data && (
          <p className="text-3xl text-muted-foreground">Couldn't match this title to the add-ons' catalog, so there are no sources for it.</p>
        )}
        {sid && addons.length > 0 && found.asked === 0 && <p className="text-3xl text-muted-foreground">None of your add-ons gives sources for this kind of title.</p>}
        {sid && found.waiting > 0 && (
          <p className="text-2xl text-muted-foreground">
            {list.length ? `Still asking ${found.waiting} ${found.waiting === 1 ? "add-on" : "add-ons"}…` : "Asking your add-ons…"}
          </p>
        )}
        {sid && found.asked > 0 && found.waiting === 0 && list.length === 0 && <p className="text-3xl text-muted-foreground">Your add-ons have no sources for this.</p>}
        {found.failed.length > 0 && (
          <p className="text-xl text-muted-foreground">Didn't answer: {found.failed.join(", ")}</p>
        )}
        {list.map((s, i) => {
          const torrent = !s.url;
          return (
            <button key={`${s.addon}-${i}`} type="button" data-nav {...(i === 0 ? { "data-autofocus": "" } : {})}
              disabled={busy !== null && busy !== i}
              onClick={() => void play(s, i)}
              className={cn("tv-focus-flat flex w-full items-start gap-8 rounded-2xl bg-card p-6 text-left", torrent && !debrid && "opacity-60")}>
              <div className="w-56 shrink-0 whitespace-pre-line text-2xl font-black leading-tight text-primary">{s.name}</div>
              <div className="min-w-0 flex-1 whitespace-pre-line break-words text-xl leading-snug text-foreground/85 line-clamp-4">{s.title}</div>
              <div className="shrink-0 text-lg text-muted-foreground">
                {busy === i ? "Asking…" : torrent ? (debrid ? SERVICE_NAMES[debrid.service] : "Torrent") : "Link"}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
