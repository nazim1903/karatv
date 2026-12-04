import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "SofaTV — Settings" },
      { name: "description", content: "Set your playlist and TV guide sources." },
      { property: "og:title", content: "SofaTV — Settings" },
      { property: "og:description", content: "Set your playlist and TV guide sources." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Settings,
});

const KEY = "sofatv-settings";

function Settings() {
  const [playlist, setPlaylist] = useState("");
  const [epg, setEpg] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { playlist?: string; epg?: string };
      setPlaylist(v.playlist ?? "");
      setEpg(v.epg ?? "");
    } catch { /* ignore bad saved data */ }
  }, []);

  const save = () => {
    localStorage.setItem(KEY, JSON.stringify({ playlist, epg }));
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const input = "tv-focus-flat mt-3 h-20 w-full rounded-2xl border-2 border-input bg-card px-6 text-3xl focus:bg-card focus:text-foreground";
  return (
    <div className="max-w-5xl p-16">
      <h1 className="mb-10 text-5xl font-black">Settings</h1>
      <label className="mb-10 block text-3xl font-semibold">
        Playlist URL (M3U)
        <input data-nav data-autofocus className={input} value={playlist} onChange={(e) => setPlaylist(e.target.value)}
          placeholder="http://example.com/playlist.m3u" inputMode="url" />
      </label>
      <label className="mb-12 block text-3xl font-semibold">
        TV guide URL (EPG / XMLTV)
        <input data-nav className={input} value={epg} onChange={(e) => setEpg(e.target.value)}
          placeholder="http://example.com/epg.xml" inputMode="url" />
      </label>
      <div className="flex items-center gap-8">
        <button data-nav onClick={save} className="tv-focus rounded-2xl bg-primary px-12 py-5 text-3xl font-bold text-primary-foreground">Save</button>
        {saved && <span className="text-3xl font-semibold text-primary">✓ Saved</span>}
      </div>
      <p className="mt-12 text-2xl text-muted-foreground">Sample channels are shown for now. Your playlist and guide will be loaded here once connected.</p>
    </div>
  );
}
