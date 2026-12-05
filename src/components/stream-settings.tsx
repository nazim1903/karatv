import { useEffect, useState } from "react";
import { checkAddon, saveAddons, saveShowAdult, useAddons, useVisibleAddons, type Addon } from "@/lib/addons";
import { debridClient, saveDebrid, savedDebrid, SERVICE_NAMES, TOKEN_PAGES, type DebridService, type DebridUser } from "@/lib/debrid";

const input = "tv-focus-flat mt-3 h-20 w-full rounded-2xl border-2 border-input bg-card px-6 text-3xl focus:bg-card focus:text-foreground";
const button = "tv-focus rounded-2xl px-10 py-4 text-2xl font-bold";

type Check = { state: "idle" } | { state: "checking" } | { state: "ok"; user: DebridUser } | { state: "error"; message: string };

const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** The debrid account: paste the API token, it's checked before it's kept. Never shown again. */
export function DebridSection() {
  const service: DebridService = "realdebrid";
  const [saved, setSaved] = useState(false);
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const [check, setCheck] = useState<Check>({ state: "idle" });

  useEffect(() => {
    const s = savedDebrid();
    setSaved(!!s);
    if (s) {
      setCheck({ state: "checking" });
      debridClient(s)
        .user()
        .then((user) => setCheck({ state: "ok", user }))
        .catch((e: unknown) => setCheck({ state: "error", message: e instanceof Error ? e.message : "Could not reach the service." }));
    }
  }, []);

  const save = async () => {
    const t = token.trim();
    if (t.length < 20) {
      setCheck({ state: "error", message: "Paste the whole API token." });
      return;
    }
    setCheck({ state: "checking" });
    try {
      const user = await debridClient({ service, token: t }).user();
      saveDebrid({ service, token: t });
      setSaved(true);
      setToken("");
      setEditing(false);
      setCheck({ state: "ok", user });
    } catch (e) {
      setCheck({ state: "error", message: e instanceof Error ? e.message : "Could not reach the service." });
    }
  };

  return (
    <section className="mt-14 rounded-3xl bg-card p-10">
      <h2 className="text-4xl font-black">Debrid</h2>
      <p className="mt-2 text-2xl text-muted-foreground">
        Plays torrents and file-host links from your add-ons, and your own {SERVICE_NAMES[service]} downloads. AllDebrid and Premiumize can be added later.
      </p>

      {saved && !editing ? (
        <div className="mt-6 flex gap-6">
          <button data-nav onClick={() => setEditing(true)} className={`${button} bg-secondary`}>Change token</button>
          <button data-nav onClick={() => { saveDebrid(null); setSaved(false); setCheck({ state: "idle" }); }} className={`${button} bg-secondary`}>Remove</button>
        </div>
      ) : (
        <>
          <label className="mt-6 block text-2xl font-semibold">
            {SERVICE_NAMES[service]} API token <span className="font-normal text-muted-foreground">(from {TOKEN_PAGES[service].replace("https://", "")})</span>
            <input data-nav className={input} type="password" value={token} onChange={(e) => setToken(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
              placeholder="Paste the token" autoComplete="off" spellCheck={false} />
          </label>
          <div className="mt-6 flex gap-6">
            <button data-nav onClick={() => void save()} className={`${button} bg-primary text-primary-foreground`}>Check and save</button>
            {saved && <button data-nav onClick={() => { setEditing(false); setToken(""); }} className={`${button} bg-secondary`}>Cancel</button>}
          </div>
        </>
      )}

      <div className="mt-6 text-2xl">
        {check.state === "checking" && <p className="text-muted-foreground">Checking with {SERVICE_NAMES[service]}…</p>}
        {check.state === "error" && <p className="font-semibold text-destructive">{check.message}</p>}
        {check.state === "ok" && (
          <p className="font-semibold text-primary">
            ✓ {SERVICE_NAMES[service]} connected · {check.user.name.slice(0, 2)}{"•".repeat(Math.max(0, check.user.name.length - 2))}
            {check.user.premiumUntil ? <span className="font-normal text-muted-foreground"> · premium until {fmtDate(check.user.premiumUntil)}</span> : null}
          </p>
        )}
      </div>
    </section>
  );
}

/** "https://torrentio.strem.fun/realdebrid=KEY/…" -> "torrentio.strem.fun": add-on links can carry keys, so only the host shows. */
const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
};

/** Stremio add-ons: paste a link ending in manifest.json. */
/** "2 lists · sources" — what an add-on brings. */
function offers(a: Addon): string {
  const lists = a.catalogs?.filter((c) => !c.searchOnly).length ?? 0;
  const parts = [lists ? `${lists} ${lists === 1 ? "list" : "lists"}` : null, a.catalogs?.some((c) => c.search) ? "search" : null, a.stream !== null ? "sources" : null];
  return parts.filter(Boolean).join(" · ");
}

export function AddonsSection() {
  const addons = useAddons();
  const { showAdult } = useVisibleAddons();
  const setAdult = (a: Addon, adult: boolean) => saveAddons(addons.map((x) => (x.url === a.url ? { ...x, adult } : x)));
  const [link, setLink] = useState("");
  const [state, setState] = useState<{ busy: boolean; message: string | null; ok: boolean }>({ busy: false, message: null, ok: false });

  const add = async () => {
    if (!link.trim()) return;
    setState({ busy: true, message: null, ok: false });
    try {
      const a = await checkAddon(link);
      if (addons.some((x) => x.url === a.url)) throw new Error("That add-on is already in the list.");
      saveAddons([...addons, a]);
      setLink("");
      setState({ busy: false, message: `✓ Added “${a.name}”${a.adult ? " (marked 18+)" : ""}.`, ok: true });
    } catch (e) {
      setState({ busy: false, message: e instanceof Error ? `Couldn't add it: ${e.message}` : "Couldn't add it.", ok: false });
    }
  };

  return (
    <section className="mt-10 rounded-3xl bg-card p-10">
      <h2 className="text-4xl font-black">Add-ons (Stremio)</h2>
      <p className="mt-2 text-2xl text-muted-foreground">
        Their lists show on the Debrid page, their sources under “Other sources”. Paste the add-on's link (it ends in manifest.json).
      </p>

      <div className="mt-6 flex items-center gap-6 rounded-2xl bg-secondary/60 px-6 py-5">
        <div className="min-w-0 flex-1">
          <div className="text-2xl font-bold">Show adult content</div>
          <div className="text-xl text-muted-foreground">
            {showAdult ? "On: 18+ add-ons are used everywhere." : "Off: 18+ add-ons, their lists, sources and history are hidden."}
          </div>
        </div>
        <button data-nav role="switch" aria-checked={showAdult} onClick={() => saveShowAdult(!showAdult)}
          className={`${button} w-36 ${showAdult ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>
          {showAdult ? "On" : "Off"}
        </button>
      </div>

      <div className="mt-6 space-y-3">
        {addons.length === 0 && <p className="text-2xl text-muted-foreground">No add-ons yet.</p>}
        {addons.map((a) => (
          <div key={a.url} className="flex items-center gap-6 rounded-2xl bg-secondary/60 px-6 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3 text-2xl font-bold">
                <span className="truncate">{a.name}</span>
                {a.adult && <span className="shrink-0 rounded-lg bg-destructive px-2 py-0.5 text-lg">18+</span>}
              </div>
              <div className="truncate text-xl text-muted-foreground">{[hostOf(a.url), offers(a)].filter(Boolean).join(" · ")}</div>
            </div>
            <button data-nav onClick={() => setAdult(a, !a.adult)} className={`${button} bg-secondary`}>
              {a.adult ? "Not 18+" : "Mark 18+"}
            </button>
            <button data-nav onClick={() => saveAddons(addons.filter((x) => x.url !== a.url))} className={`${button} bg-secondary`}>Remove</button>
          </div>
        ))}
      </div>

      <label className="mt-6 block text-2xl font-semibold">
        Add-on link
        <input data-nav className={input} value={link} onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void add(); }}
          placeholder="https://…/manifest.json" inputMode="url" autoComplete="off" spellCheck={false} />
      </label>
      <div className="mt-6 flex items-center gap-6">
        <button data-nav disabled={state.busy} onClick={() => void add()} className={`${button} bg-primary text-primary-foreground`}>
          {state.busy ? "Checking…" : "Add"}
        </button>
        {state.message && <p className={`text-2xl ${state.ok ? "text-primary" : "text-destructive"}`}>{state.message}</p>}
      </div>
    </section>
  );
}
