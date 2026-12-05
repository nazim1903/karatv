import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Progress, VodPoster } from "@/components/tv";
import { debridClient, fmtSize, SERVICE_NAMES, useDebrid, useLibrary, useLibraryFiles, type LibraryFile } from "@/lib/debrid";
import { parseName, useLook } from "@/lib/debrid-meta";
import { fileTitle, playTarget, sortFiles } from "@/lib/debrid-play";
import { useContinueWatching } from "@/lib/vod";
import { useFocusWhenLoaded } from "@/lib/spatial-nav";

export const Route = createFileRoute("/debrid/$id")({
  head: () => ({
    meta: [
      { title: "KaraTV — Debrid" },
      { name: "description", content: "A film or series from your debrid account." },
      { property: "og:title", content: "KaraTV — Debrid" },
      { property: "og:description", content: "A film or series from your debrid account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DebridTitle,
});

function DebridTitle() {
  const { id } = Route.useParams();
  const debrid = useDebrid();
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const item = useLibrary(debrid).data?.find((t) => t.id === id);
  const parsed = item ? parseName(item.name) : null;
  const look = useLook(parsed).data;
  const files = useLibraryFiles(debrid, item?.status === "ready" ? id : null);
  const progress = useContinueWatching();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  useFocusWhenLoaded(!!files.data || item?.status !== undefined && item.status !== "ready");

  const back = () => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/debrid" }));

  const play = async (f: LibraryFile) => {
    if (!debrid || !item) return;
    setBusy(f.id);
    setError(null);
    try {
      void navigate(await playTarget(debrid, item, f, look));
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!debrid || !item) return;
    if (!confirm) return setConfirm(true);
    try {
      await debridClient(debrid).remove(item.id);
      await queryClient.invalidateQueries({ queryKey: ["debrid-library"] });
      void router.navigate({ to: "/debrid", replace: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!item || !parsed) return <div className="p-16 text-3xl text-muted-foreground">Loading…</div>;
  const name = look?.name ?? parsed.title;
  const list = sortFiles(files.data ?? []);
  const single = list.length === 1 ? list[0] : undefined;
  const watchedOf = (f: LibraryFile) => progress.find((w) => w.key === `dl-${item.id}-${f.id}`);

  return (
    <div className="relative min-h-screen">
      {look?.background && (
        <>
          <img src={look.background} alt="" referrerPolicy="no-referrer" className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-25" />
          <div className="pointer-events-none fixed inset-0 bg-linear-to-r from-background via-background/85 to-background/40" />
        </>
      )}
      <button type="button" data-nav onClick={back}
        className="tv-focus relative mx-16 mt-10 inline-flex items-center gap-3 rounded-2xl bg-secondary/90 px-8 py-4 text-2xl font-bold">
        <ArrowLeft className="h-7 w-7" /> Back
      </button>

      <div className="relative flex gap-14 p-16 pt-8 portrait:flex-col">
        <VodPoster name={name} poster={look?.poster ?? null} className="w-80 shrink-0 shadow-2xl portrait:w-44" />
        <div className="min-w-0 max-w-5xl pt-2">
          <h1 className="text-6xl font-black leading-tight">{name}</h1>
          <div className="mt-4 text-2xl text-muted-foreground">
            {[look?.year ?? parsed.year, look?.genres?.slice(0, 3).join(", "), parsed.kind === "series" ? "Series" : null, fmtSize(item.bytes)].filter(Boolean).join(" · ")}
          </div>
          {look?.plot && <p className="mt-6 line-clamp-5 text-3xl leading-relaxed">{look.plot}</p>}
          {error && <p className="mt-6 text-2xl text-destructive">{error}</p>}

          {item.status !== "ready" && (
            <div className="mt-8 w-[30rem] space-y-3 text-2xl text-muted-foreground">
              <p>{item.status === "error" ? `${SERVICE_NAMES[debrid?.service ?? "realdebrid"]} couldn't fetch this one.` : `Still fetching · ${Math.round(item.progress)}%`}</p>
              {item.status !== "error" && <Progress value={item.progress / 100} />}
            </div>
          )}
          {files.isPending && item.status === "ready" && <p className="mt-8 text-2xl text-muted-foreground">Loading…</p>}

          {single && (() => {
            const w = watchedOf(single);
            return (
              <div className="mt-10 space-y-6">
                {w && <div className="w-[30rem]"><Progress value={w.pos / w.dur} /></div>}
                <button data-nav data-autofocus disabled={busy !== null} onClick={() => void play(single)}
                  className="tv-focus rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">
                  {busy ? "Starting…" : w ? "▶ Resume" : "▶ Play"}
                </button>
              </div>
            );
          })()}
        </div>
      </div>

      {list.length > 1 && (
        <div className="relative space-y-4 px-16 pb-10">
          <h2 className="mb-2 text-3xl font-bold">{parsed.kind === "series" ? "Episodes" : "Files"}</h2>
          {list.map((f, i) => {
            const p = parseName(f.name);
            const w = watchedOf(f);
            return (
              <button key={f.id} data-nav {...(i === 0 ? { "data-autofocus": "" } : {})} disabled={busy !== null} onClick={() => void play(f)}
                className="tv-focus-flat flex w-full items-center gap-6 rounded-2xl bg-card/80 p-5 text-left">
                <span className="w-28 shrink-0 text-2xl font-black">
                  {p.episode !== undefined ? `S${p.season ?? 1} E${p.episode}` : `${i + 1}`}
                </span>
                <span className="min-w-0 flex-1 space-y-2">
                  <span className="block truncate text-2xl font-semibold">{busy === f.id ? "Starting…" : p.episode !== undefined ? `Episode ${p.episode}` : fileTitle(item, f, look)}</span>
                  {w && <span className="block w-80"><Progress value={w.pos / w.dur} /></span>}
                </span>
                <span className="shrink-0 text-xl text-muted-foreground">{fmtSize(f.bytes)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative px-16 pb-16">
        <button data-nav onClick={() => void remove()} onBlur={() => setConfirm(false)}
          className="tv-focus rounded-2xl bg-secondary/80 px-8 py-3 text-xl font-semibold text-muted-foreground">
          {confirm ? "Press again to remove it" : `Remove from ${SERVICE_NAMES[debrid?.service ?? "realdebrid"]}`}
        </button>
      </div>
    </div>
  );
}
