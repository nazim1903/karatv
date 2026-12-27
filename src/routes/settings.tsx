import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Captions, History, ListVideo } from "lucide-react";
import { Fact, SettingsCard, StatusPill, settingsButton, settingsInput } from "@/components/settings-card";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { PhoneLinkCode } from "@/components/phone-link";
import { SubtitleSettings } from "@/components/subtitles";
import { normaliseSyncAddress, saveSyncAddress, savedSyncAddress, syncNow, useHistory, useSyncStatus } from "@/lib/history";
import { checkForUpdate, startUpdate, useUpdate } from "@/lib/update";
import { startFresh } from "@/lib/first-run";
import { clearGroups } from "@/lib/channels";
import { accountInfo, connect, savePlaylistLink, savedAccount, savedPlaylistLink, type AccountInfo } from "@/lib/xtream";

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
function masked() {
  const a = savedAccount();
  if (a?.m3u) return `${a.base} · M3U playlist`;
  return a ? `${a.base} · user ${a.username.slice(0, 2)}${"•".repeat(Math.max(0, a.username.length - 2))}` : "";
}

function Settings() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [playlist, setPlaylist] = useState("");
  const [editing, setEditing] = useState(false);
  const [check, setCheck] = useState<Check>({ state: "idle" });

  useEffect(() => {
    const saved = savedPlaylistLink();
    setCurrent(saved);
    setEditing(saved === "");
    const account = savedAccount();
    if (account) {
      setCheck({ state: "checking" });
      accountInfo(account)
        .then((info) => setCheck({ state: "ok", info }))
        .catch((e: unknown) => setCheck({ state: "error", message: e instanceof Error ? e.message : "Could not reach the provider." }));
    }
  }, []);

  const save = async (link = playlist) => {
    setCheck({ state: "checking" });
    try {
      const before = savedAccount();
      const { account, info } = await connect(link);
      // another provider: its groups have to be chosen (the same login on a new address keeps them)
      const other = !before || !before.m3u !== !account.m3u || (account.m3u ? before.base !== account.base : before.username !== account.username);
      if (other) {
        startFresh();
        clearGroups();
      }
      savePlaylistLink(link.trim(), !!account.m3u);
      setCurrent(link.trim());
      setPlaylist("");
      setEditing(false);
      setCheck({ state: "ok", info });
      queryClient.removeQueries();
      if (other) void navigate({ to: "/groups" });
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

  const status =
    check.state === "ok" ? <StatusPill tone="ok">{check.info.status}</StatusPill>
    : check.state === "checking" ? <StatusPill tone="busy">Checking…</StatusPill>
    : check.state === "error" ? <StatusPill tone="bad">Not connected</StatusPill>
    : <StatusPill tone="off">No playlist</StatusPill>;

  return (
    <div className="mx-auto w-full max-w-[96rem] px-14 pb-8 pt-10 portrait:p-5">
      <header className="mb-6 flex items-baseline gap-5 portrait:mb-5 portrait:block">
        <h1 className="text-4xl font-black tracking-tight">Settings</h1>
        <p className="text-lg text-muted-foreground portrait:mt-1">Your playlist, what you watched, and subtitles.</p>
        <UpdateButton />
      </header>

      <div className="grid grid-cols-2 items-start gap-6 portrait:grid-cols-1 portrait:gap-4">
        <SettingsCard icon={<ListVideo />} title="Playlist" hint="Live TV, films and series from your provider" status={status}>
          {current && !editing ? (
            <>
              <div>
                <Fact label="Provider">{masked()}</Fact>
                {check.state === "ok" && check.info.expires && <Fact label="Subscription">until {fmtDate(check.info.expires)}</Fact>}
                {check.state === "ok" && check.info.titles !== undefined && <Fact label="In the playlist">{check.info.titles.toLocaleString("en-GB")} channels and titles</Fact>}
                {check.state === "ok" && check.info.titles === undefined && (
                  <Fact label="Streams">
                    {check.info.maxConnections === 1 ? "1 at a time" : `${check.info.maxConnections} at a time`}
                    {check.info.activeConnections > 0 ? ` · ${check.info.activeConnections} playing now` : ""}
                  </Fact>
                )}
              </div>
              {check.state === "error" && <p className="mt-3 text-lg text-red-300">{check.message}</p>}
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to="/groups" data-nav data-autofocus className={`${settingsButton} bg-primary text-primary-foreground`}>
                  Choose groups
                </Link>
                <button data-nav onClick={() => setEditing(true)} className={`${settingsButton} bg-secondary`}>Change link</button>
                <button data-nav onClick={remove} className={`${settingsButton} bg-secondary`}>Remove</button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-7">
                <div className="min-w-0 flex-1">
                  <label className="block text-lg font-semibold">
                    Playlist link (M3U / Xtream)
                    <input data-nav data-autofocus className={`${settingsInput} mt-2`} value={playlist} onChange={(e) => setPlaylist(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
                      placeholder="http://…" inputMode="url" autoComplete="off" spellCheck={false} />
                  </label>
                  {check.state === "error" && <p className="mt-3 text-lg text-red-300">{check.message}</p>}
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button data-nav onClick={() => void save()} className={`${settingsButton} bg-primary text-primary-foreground`}>Check and save</button>
                    {current && <button data-nav onClick={() => { setEditing(false); setPlaylist(""); }} className={`${settingsButton} bg-secondary`}>Cancel</button>}
                  </div>
                </div>
                <PhoneLinkCode onLink={(link) => void save(link)} />
              </div>
            </>
          )}
        </SettingsCard>

        <SyncSettings />

        <SubtitleSettings />
      </div>
    </div>
  );
}

/** The app's version and the button that brings the newest one from GitHub (not in the web copy). */
function UpdateButton() {
  const u = useUpdate();
  if (!u.version) return null;
  const working = u.state === "checking" || u.state === "downloading" || u.state === "installing";
  const text =
    u.state === "checking" ? "Checking…"
    : u.state === "current" ? `Version ${u.version} · up to date`
    : u.state === "check-failed" ? "Couldn't reach GitHub"
    : u.state === "downloading" ? `Downloading ${u.pct}%`
    : u.state === "installing" ? "Installing: say yes if asked"
    : u.state === "permission" ? "Allow KaraTV, then open it again and press Update"
    : u.state === "cancelled" ? "Update cancelled"
    : u.state === "error" ? "The update didn't work, try again"
    : `Version ${u.version}`;
  return (
    <div className="ml-auto flex items-center gap-6 portrait:ml-0 portrait:mt-3">
      <span className={`text-lg ${u.state === "error" || u.state === "check-failed" ? "text-red-300" : "text-muted-foreground"}`}>{text}</span>
      <button data-nav aria-disabled={working} onClick={() => (u.latest ? startUpdate() : void checkForUpdate())}
        className={`${settingsButton} ${u.latest ? "bg-primary text-primary-foreground" : "bg-secondary"} ${working ? "opacity-60" : ""}`}>
        {u.latest ? `Update to ${u.latest}` : "Check for updates"}
      </button>
    </div>
  );
}

/** The home server that keeps the watch history for every device (web/server.mjs). */
function SyncSettings() {
  const [saved, setSaved] = useState("");
  const [address, setAddress] = useState("");
  const [editing, setEditing] = useState(false);
  const status = useSyncStatus();
  const count = useHistory().length;
  // the remote's focus follows: into the box when it opens, back to the button when it closes
  const field = useRef<HTMLInputElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    setSaved(savedSyncAddress());
  }, []);
  useEffect(() => {
    if (editing) opened.current = true;
    if (!opened.current) return;
    const id = requestAnimationFrame(() => (editing ? field.current : change.current)?.focus());
    return () => cancelAnimationFrame(id);
  }, [editing]);
  const save = () => {
    const a = normaliseSyncAddress(address);
    saveSyncAddress(a);
    setSaved(a);
    setEditing(false);
  };
  const shown = saved.replace(/^https?:\/\//, "");
  const pill =
    !saved ? <StatusPill tone="off">This device only</StatusPill>
    : status.state === "ok" ? <StatusPill tone="ok">Shared</StatusPill>
    : status.state === "error" ? <StatusPill tone="bad">Can't reach the server</StatusPill>
    : <StatusPill tone="busy">Sharing…</StatusPill>;
  return (
    <SettingsCard icon={<History />} tone="emerald" title="Watch history" hint="Every TV and phone knows where you stopped" status={pill}>
      {editing ? (
        <>
          <label className="block text-lg font-semibold">
            Home server
            <input ref={field} data-nav className={`${settingsInput} mt-2`} value={address} onChange={(e) => setAddress(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") save(); }}
              placeholder="192.168.4.24:3010" inputMode="url" autoComplete="off" spellCheck={false} />
          </label>
          <div className="mt-5 flex flex-wrap gap-3">
            <button data-nav onClick={save} className={`${settingsButton} bg-primary text-primary-foreground`}>Save</button>
            <button data-nav onClick={() => setEditing(false)} className={`${settingsButton} bg-secondary`}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <div>
            <Fact label="Home server">{shown || "None"}</Fact>
            <Fact label="Titles">{count}</Fact>
            {status.state === "ok" && saved && (
              <Fact label="Last shared">{new Date(status.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</Fact>
            )}
          </div>
          {status.state === "error" && saved && <p className="mt-3 text-lg text-red-300">{status.message}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <button ref={change} data-nav onClick={() => { setAddress(shown); setEditing(true); }} className={`${settingsButton} bg-secondary`}>
              {saved ? "Change server" : "Add home server"}
            </button>
            {saved && <button data-nav onClick={() => void syncNow()} className={`${settingsButton} bg-secondary`}>Share now</button>}
            {saved && <button data-nav onClick={() => { saveSyncAddress(""); setSaved(""); }} className={`${settingsButton} bg-secondary`}>Stop sharing</button>}
          </div>
        </>
      )}
    </SettingsCard>
  );
}
