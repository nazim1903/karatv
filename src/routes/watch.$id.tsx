import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChannelLogo, Progress } from "@/components/tv";
import { CHANNELS, channelById, fmtTime, getNowNext, titleById } from "@/lib/data";
import { useNow } from "@/lib/use-now";

export const Route = createFileRoute("/watch/$id")({
  loader: ({ params }) => {
    const ch = channelById(params.id);
    const t = titleById(params.id);
    if (!ch && !t) throw notFound();
    return { id: params.id };
  },
  head: () => ({
    meta: [
      { title: "SofaTV — Now playing" },
      { name: "description", content: "Full-screen player." },
      { property: "og:title", content: "SofaTV — Now playing" },
      { property: "og:description", content: "Full-screen player." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  errorComponent: () => <div className="grid h-screen place-items-center text-3xl">This channel couldn't load. Press Back.</div>,
  notFoundComponent: () => <div className="grid h-screen place-items-center text-3xl">Channel not found. Press Back.</div>,
  component: Player,
});

function Player() {
  const { id } = Route.useLoaderData();
  const navigate = useNavigate();
  const now = useNow();
  const ch = channelById(id);
  const t = titleById(id);
  const [visible, setVisible] = useState(true);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(() => {
    setVisible(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setVisible(false), 5000);
  }, []);

  useEffect(() => {
    show();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Backspace" || e.key === "GoBack" || e.key === "BrowserBack") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (ch && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        const i = CHANNELS.findIndex((c) => c.id === ch.id);
        const n = CHANNELS[(i + (e.key === "ArrowUp" ? 1 : -1) + CHANNELS.length) % CHANNELS.length];
        if (n) void navigate({ to: "/watch/$id", params: { id: n.id }, replace: true });
      }
      if (e.key === "Enter" && visible) {
        setVisible(false);
        return;
      }
      show();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [ch, navigate, show, visible]);

  const hue = ch?.hue ?? t?.hue ?? 250;
  const nn = ch ? getNowNext(ch, now) : null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-background" data-ready={ready ? "yes" : "no"}>
      <div className="absolute inset-0" style={{ animation: "drift 20s ease-in-out infinite",
        background: `radial-gradient(circle at 30% 40%, oklch(0.55 0.2 ${hue}), oklch(0.2 0.06 ${hue + 60}) 60%, oklch(0.1 0.02 265))` }} />
      <div className="absolute inset-x-0 top-24 grid place-items-center">
        <div className="text-center opacity-40">
          <div className="text-[12rem] font-black leading-none">{ch?.short ?? t?.title}</div>
          <div className="mt-4 text-3xl">Sample stream — add your playlist in Settings</div>
        </div>
      </div>

      <div className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-background via-background/90 to-transparent px-20 pt-40 pb-16 transition-all duration-300 ${visible ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0"}`}>
        <div className="flex items-end gap-10">
          {ch && <ChannelLogo ch={ch} size="xl" />}
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex items-center gap-6 text-3xl text-muted-foreground">
              {ch ? <span>{ch.number} · {ch.name}</span> : <span>{t?.kind === "series" ? `Series · ${t.episode ?? "S1 E1"}` : "Film"}</span>}
              <span className="ml-auto text-5xl font-bold text-foreground tabular-nums">{fmtTime(now)}</span>
            </div>
            <div className="truncate text-6xl font-black">{nn?.now?.title ?? t?.title}</div>
            {nn?.now && (
              <div className="flex items-center gap-6 text-2xl">
                <span className="tabular-nums">{fmtTime(nn.now.start)}</span>
                <div className="flex-1"><Progress value={nn.progress} /></div>
                <span className="tabular-nums">{fmtTime(nn.now.end)}</span>
              </div>
            )}
            {t && <Progress value={t.progress ?? 0.02} />}
            {nn?.next && (
              <div className="text-3xl text-muted-foreground">
                Next <span className="font-bold text-primary">{fmtTime(nn.next.start)}</span> {nn.next.title}
              </div>
            )}
          </div>
        </div>
        <div className="mt-8 text-xl text-muted-foreground">
          {ch ? "▲▼ change channel · OK hide info · Back to exit" : "OK hide info · Back to exit"}
        </div>
      </div>
    </div>
  );
}
