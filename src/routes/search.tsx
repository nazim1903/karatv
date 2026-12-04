import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ChannelLogo, Poster } from "@/components/tv";
import { CHANNELS, TITLES, getNowNext } from "@/lib/data";
import { useNow } from "@/lib/use-now";

export const Route = createFileRoute("/search")({
  head: () => ({
    meta: [
      { title: "SofaTV — Search" },
      { name: "description", content: "Find channels, films and series with the on-screen keyboard." },
      { property: "og:title", content: "SofaTV — Search" },
      { property: "og:description", content: "Find channels, films and series with the on-screen keyboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Search,
});

const KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890".split("");

function Search() {
  const [q, setQ] = useState("");
  const now = useNow();
  const term = q.trim().toLowerCase();
  const chans = term ? CHANNELS.filter((c) => c.name.toLowerCase().includes(term) || (getNowNext(c, now).now?.title.toLowerCase().includes(term) ?? false)) : [];
  const titles = term ? TITLES.filter((t) => t.title.toLowerCase().includes(term) || t.genre.toLowerCase().includes(term)) : [];

  const key = "tv-focus-flat grid h-16 place-items-center rounded-xl bg-secondary text-3xl font-bold";
  return (
    <div className="flex h-screen gap-12 p-12">
      <div className="w-[34rem] shrink-0">
        <h1 className="mb-6 text-4xl font-black">Search</h1>
        <div className="mb-6 flex h-20 items-center rounded-2xl border-2 border-input bg-card px-6 text-4xl font-semibold">
          {q || <span className="text-muted-foreground">Type a name…</span>}
          <span className="ml-1 h-10 w-1 animate-pulse bg-primary" />
        </div>
        <div className="grid grid-cols-6 gap-3">
          {KEYS.map((k, i) => (
            <button key={k} data-nav {...(i === 0 ? { "data-autofocus": "" } : {})} className={key} onClick={() => setQ((v) => v + k)}>{k}</button>
          ))}
          <button data-nav className={`${key} col-span-3 text-2xl`} onClick={() => setQ((v) => v + " ")}>Space</button>
          <button data-nav className={`${key} col-span-2 text-2xl`} onClick={() => setQ((v) => v.slice(0, -1))}>⌫ Delete</button>
          <button data-nav className={`${key} text-2xl`} onClick={() => setQ("")}>Clear</button>
        </div>
      </div>
      <div className="no-scrollbar min-w-0 flex-1 overflow-y-auto pt-24">
        {!term && <p className="text-3xl text-muted-foreground">Results appear here as you type.</p>}
        {term && chans.length + titles.length === 0 && <p className="text-3xl text-muted-foreground">Nothing found for “{q}”.</p>}
        {chans.length > 0 && <h2 className="mb-4 text-3xl font-bold">Channels</h2>}
        <div className="mb-10 grid grid-cols-2 gap-5">
          {chans.map((c) => (
            <Link key={c.id} to="/watch/$id" params={{ id: c.id }} data-nav className="tv-focus flex items-center gap-5 rounded-2xl bg-card p-4">
              <ChannelLogo ch={c} size="sm" />
              <div className="min-w-0">
                <div className="truncate text-2xl font-bold">{c.name}</div>
                <div className="truncate text-xl text-muted-foreground">{getNowNext(c, now).now?.title}</div>
              </div>
            </Link>
          ))}
        </div>
        {titles.length > 0 && <h2 className="mb-4 text-3xl font-bold">Films & series</h2>}
        <div className="grid grid-cols-5 gap-6 p-2">
          {titles.map((t) => (
            <Link key={t.id} to="/movies/$id" params={{ id: t.id }} data-nav className="tv-focus rounded-2xl"><Poster t={t} /></Link>
          ))}
        </div>
      </div>
    </div>
  );
}
