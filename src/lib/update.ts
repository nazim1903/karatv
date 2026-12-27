import { useSyncExternalStore } from "react";
import { downloadText } from "./download";

/**
 * New versions of the Fire Stick / Android and Windows apps, from the GitHub releases page. The
 * page looks for a newer version; the app itself downloads and installs it. The web copy has no
 * version of its own (the server always has the newest screens), so nothing shows there.
 */
const LATEST = (import.meta.env["VITE_UPDATE_API"] as string | undefined) || "https://api.github.com/repos/nazim1903/karatv/releases/latest";
/** A small file in every release with its version. GitHub's API allows only 60 questions an hour per home. */
const VERSION_FILE = "https://github.com/nazim1903/karatv/releases/latest/download/latest.yml";
const EVERY = 6 * 3600_000;

async function newestVersion(): Promise<string> {
  if (!import.meta.env["VITE_UPDATE_API"]) {
    const v = await downloadText(VERSION_FILE, 0).then((t) => /^version:\s*["']?([\d.]+)/m.exec(t)?.[1], () => undefined);
    if (v) return v;
  }
  const res = await fetch(LATEST, { cache: "no-store" });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return String(((await res.json()) as { tag_name?: string }).tag_name ?? "");
}

type UpdateBridge = { version?(): string; update?(): void };
type FromApp = { state: "downloading"; pct: number } | { state: "installing" | "permission" | "cancelled" } | { state: "error"; message?: string };
export type Update = {
  /** the installed version; "" when this copy can't update itself */
  version: string;
  /** the newer version on GitHub, if any */
  latest: string | null;
  state: "idle" | "checking" | "current" | "check-failed" | "downloading" | "installing" | "permission" | "cancelled" | "error";
  pct: number;
};

const NONE: Update = { version: "", latest: null, state: "idle", pct: 0 };
let now = NONE;
const listeners = new Set<() => void>();
const set = (u: Partial<Update>) => {
  now = { ...now, ...u };
  listeners.forEach((l) => l());
};

const bridge = () => (window as unknown as { KaraTVNative?: UpdateBridge }).KaraTVNative;

/** "v1.10.0" is newer than "1.9" */
export function isNewer(a: string, b: string): boolean {
  const n = (v: string) => v.replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  const x = n(a), y = n(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

const busy = () => now.state === "checking" || now.state === "downloading" || now.state === "installing";

export async function checkForUpdate(): Promise<void> {
  if (!now.version || busy()) return;
  set({ state: "checking" });
  try {
    const tag = await newestVersion();
    const latest = isNewer(tag, now.version) ? tag.replace(/^v/i, "") : null;
    set({ latest, state: latest ? "idle" : "current" });
  } catch {
    set({ state: "check-failed" });
  }
}

/** Download and install the new version (the app closes for it). */
export function startUpdate(): void {
  if (busy()) return;
  set({ state: "downloading", pct: 0 });
  bridge()?.update?.();
}

let installed = false;
export function installUpdates(): void {
  const b = bridge();
  if (installed || !b?.update || !b.version) return;
  installed = true;
  set({ version: b.version() });
  (window as unknown as { __karatvUpdate: (m: FromApp) => void }).__karatvUpdate = (m) =>
    set({ state: m.state, pct: m.state === "downloading" ? m.pct : 0 });
  void checkForUpdate();
  setInterval(() => void checkForUpdate(), EVERY);
}

export const useUpdate = (): Update =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => now,
    () => NONE,
  );
