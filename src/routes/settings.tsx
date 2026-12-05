import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AddonsSection, DebridSection } from "@/components/stream-settings";
import { SubtitleSettings } from "@/components/subtitles";
import { accountInfo, parsePlaylistLink, savePlaylistLink, savedPlaylistLink, type AccountInfo } from "@/lib/xtream";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "KaraTV — Settings" },
      { name: "description", content: "Set your playlist and TV guide sources." },
      { property: "og:title", content: "KaraTV — Settings" },
      { property: "og:description", content: "Set your playlist and TV guide sources." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Settings,
});

type Check = { state: "idle" } | { state: "checking" } | { state: "ok"; info: AccountInfo } | { state: "error"; message: string };

function fmtDate(t: number) {
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** Never show the password: "http://host/get.php?username=ab…&password=••••" */
function masked(link: string) {
  const a = parsePlaylistLink(link);
  return a ? `${a.base} · user ${a.username.slice(0, 2)}${"•".repeat(Math.max(0, a.username.length - 2))}` : "";
}

function Settings() {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState("");
  const [playlist, setPlaylist] = useState("");
  const [editing, setEditing] = useState(false);
  const [check, setCheck] = useState<Check>({ state: "idle" });

  useEffect(() => {
    const saved = savedPlaylistLink();
    setCurrent(saved);
    setEditing(saved === "");
    const account = parsePlaylistLink(saved);
    if (account) {
      setCheck({ state: "checking" });
      accountInfo(account)
        .then((info) => setCheck({ state: "ok", info }))
        .catch((e: unknown) => setCheck({ state: "error", message: e instanceof Error ? e.message : "Could not reach the provider." }));
    }
  }, []);

  const save = async () => {
    const account = parsePlaylistLink(playlist);
    if (!account) {
      setCheck({ state: "error", message: "That doesn't look like a playlist link. It should contain username= and password=." });
      return;
    }
    setCheck({ state: "checking" });
    try {
      const info = await accountInfo(account);
      savePlaylistLink(playlist.trim());
      setCurrent(playlist.trim());
      setPlaylist("");
      setEditing(false);
      setCheck({ state: "ok", info });
      await queryClient.invalidateQueries({ queryKey: ["live-channels"] });
    } catch (e) {
      setCheck({ state: "error", message: e instanceof Error ? e.message : "Could not reach the provider." });
    }
  };

  const remove = () => {
    savePlaylistLink("");
    localStorage.removeItem("sofatv-live-cache-v4");
    setCurrent("");
    setEditing(true);
    setCheck({ state: "idle" });
  };

  const input = "tv-focus-flat mt-3 h-20 w-full rounded-2xl border-2 border-input bg-card px-6 text-3xl focus:bg-card focus:text-foreground";
  const button = "tv-focus rounded-2xl px-12 py-5 text-3xl font-bold";
  return (
    <div className="max-w-5xl p-16">
      <h1 className="mb-10 text-5xl font-black">Settings</h1>

      {current && !editing ? (
        <section className="mb-10 rounded-3xl bg-card p-10 portrait:p-5">
          <div className="text-2xl text-muted-foreground">Your playlist</div>
          <div className="mt-2 truncate text-3xl font-bold">{masked(current)}</div>
          <div className="mt-6 flex flex-wrap gap-6 portrait:gap-3">
            <button data-nav data-autofocus onClick={() => setEditing(true)} className={`${button} bg-secondary`}>Change link</button>
            <button data-nav onClick={remove} className={`${button} bg-secondary`}>Remove</button>
          </div>
          <Link to="/groups" data-nav className={`${button} mt-6 inline-block bg-primary text-primary-foreground`}>
            Choose groups (TV, films, series)
          </Link>
        </section>
      ) : (
        <>
          <label className="mb-10 block text-3xl font-semibold">
            Playlist link (M3U / Xtream)
            <input data-nav data-autofocus className={input} value={playlist} onChange={(e) => setPlaylist(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
              placeholder="http://provider/get.php?username=…&password=…" inputMode="url" autoComplete="off" spellCheck={false} />
          </label>
          <div className="mb-10 flex items-center gap-8">
            <button data-nav onClick={() => void save()} className={`${button} bg-primary text-primary-foreground`}>Check and save</button>
            {current && <button data-nav onClick={() => { setEditing(false); setPlaylist(""); }} className={`${button} bg-secondary`}>Cancel</button>}
          </div>
        </>
      )}

      {check.state === "checking" && <p className="text-3xl text-muted-foreground">Checking with your provider…</p>}
      {check.state === "error" && <p className="text-3xl font-semibold text-destructive">{check.message}</p>}
      {check.state === "ok" && (
        <div className="space-y-3 text-3xl">
          <p className="font-semibold text-primary">✓ Connected · {check.info.status}</p>
          {check.info.expires && <p className="text-muted-foreground">Subscription runs until {fmtDate(check.info.expires)}</p>}
          <p className="text-muted-foreground">
            {check.info.maxConnections === 1 ? "1 stream at a time" : `${check.info.maxConnections} streams at a time`}
            {check.info.activeConnections > 0 ? ` · ${check.info.activeConnections} playing now` : ""}
          </p>
          <p className="text-muted-foreground">Pick which TV, film and series groups to show under “Choose groups”.</p>
        </div>
      )}

      <DebridSection />
      <AddonsSection />
      <SubtitleSettings />
    </div>
  );
}
