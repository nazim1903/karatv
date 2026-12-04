import { appFetch } from "./native";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/**
 * Debrid services: they fetch a torrent or a file-host link for you and hand back a normal
 * web link the player can open. The API token lives only on this device (localStorage).
 *
 * Real-Debrid is built in; the `DebridClient` shape is what another service (AllDebrid,
 * Premiumize…) would implement to plug in.
 */

export type DebridService = "realdebrid";
export const SERVICE_NAMES: Record<DebridService, string> = { realdebrid: "Real-Debrid" };
export const TOKEN_PAGES: Record<DebridService, string> = { realdebrid: "https://real-debrid.com/apitoken" };

export type DebridSettings = { service: DebridService; token: string };

export type DebridUser = { name: string; premiumUntil: number | null };

export type LibraryItem = {
  id: string;
  name: string;
  bytes: number;
  status: "ready" | "downloading" | "queued" | "error";
  progress: number; // 0..100
  added: number;
};

export type LibraryFile = { id: string; name: string; bytes: number; link: string | null };

/** What playing a torrent gave: a link to play, or "not ready yet" (the service is fetching it). */
export type Resolved = { ready: true; url: string; name: string; libraryId: string } | { ready: false; progress: number; libraryId: string };

export interface DebridClient {
  user(): Promise<DebridUser>;
  library(): Promise<LibraryItem[]>;
  files(id: string): Promise<LibraryFile[]>;
  /** A playable link for a file of the library. */
  playLink(file: LibraryFile): Promise<string>;
  addMagnet(magnet: string): Promise<string>;
  remove(id: string): Promise<void>;
  /** A torrent from an add-on: add it, pick the file, and play it if the service already has it. */
  resolveTorrent(infoHash: string, fileIdx: number | undefined, fileName: string | undefined): Promise<Resolved>;
}

const KEY = "sofatv-debrid";
const HIDDEN_KEY = "sofatv-debrid-hidden";

/** Items fetched for 18+ sources: kept off the Debrid page (they stay in the debrid account). */
function hiddenIds(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
export function hideFromLibrary(id: string): void {
  const ids = hiddenIds();
  ids.add(id);
  localStorage.setItem(HIDDEN_KEY, JSON.stringify([...ids].slice(-500)));
}
const VIDEO = /\.(mkv|mp4|m4v|avi|mov|webm|ts|wmv|mpg|mpeg)$/i;
export const isVideo = (name: string) => VIDEO.test(name);

export function savedDebrid(): DebridSettings | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as DebridSettings | null;
    return v && v.token && v.service in SERVICE_NAMES ? v : null;
  } catch {
    return null;
  }
}

export function saveDebrid(v: DebridSettings | null): void {
  if (v) localStorage.setItem(KEY, JSON.stringify(v));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("sofatv-debrid"));
}

export function useDebrid(): DebridSettings | null {
  const [v, setV] = useState<DebridSettings | null>(null);
  useEffect(() => {
    const read = () => setV(savedDebrid());
    read();
    window.addEventListener("sofatv-debrid", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("sofatv-debrid", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return v;
}

export function debridClient(s: DebridSettings): DebridClient {
  return realDebrid(s.token);
}

// --- Real-Debrid -------------------------------------------------------------------------

const RD = "https://api.real-debrid.com/rest/1.0";
const RD_ERRORS: Record<number, string> = {
  8: "Real-Debrid did not accept the token. Copy it again from real-debrid.com/apitoken.",
  9: "Real-Debrid refused: this needs a premium account.",
  20: "This needs a Real-Debrid premium account.",
  21: "Real-Debrid's list of active downloads is full. Remove some from the Debrid list.",
  22: "Real-Debrid refused this from your IP address.",
  24: "Real-Debrid's download limit for today is reached.",
  35: "Real-Debrid does not allow this torrent (infringing file).",
};

type RdTorrent = { id: string; filename: string; bytes: number; status: string; progress: number; added: string; links: string[] };
type RdInfo = RdTorrent & { files: { id: number; path: string; bytes: number; selected: number }[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function realDebrid(token: string): DebridClient {
  async function call<T>(path: string, init: { method?: string; form?: Record<string, string> } = {}): Promise<T> {
    const res = await appFetch(`${RD}${path}`, {
      method: init.method ?? (init.form ? "POST" : "GET"),
      headers: { Authorization: `Bearer ${token}`, ...(init.form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      ...(init.form ? { body: new URLSearchParams(init.form).toString() } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 204) return undefined as T;
    const body = (await res.json().catch(() => ({}))) as { error?: string; error_code?: number };
    if (!res.ok) {
      if (res.status === 401) throw new Error(RD_ERRORS[8]);
      throw new Error(RD_ERRORS[body.error_code ?? -1] ?? `Real-Debrid answered: ${body.error ?? res.status}.`);
    }
    return body as T;
  }

  const status = (s: string): LibraryItem["status"] =>
    s === "downloaded" ? "ready" : s === "downloading" || s === "compressing" || s === "uploading" ? "downloading" : s === "queued" || s === "waiting_files_selection" || s === "magnet_conversion" ? "queued" : "error";

  // the links come in the same order as the selected files
  const filesOf = (info: RdInfo): LibraryFile[] => {
    const selected = info.files.filter((f) => f.selected === 1);
    return selected
      .map((f, i) => ({ id: String(f.id), name: f.path.replace(/^.*\//, ""), bytes: f.bytes, link: info.links[i] ?? null }))
      .filter((f) => isVideo(f.name));
  };

  const unrestrict = async (link: string) => (await call<{ download: string }>("/unrestrict/link", { form: { link } })).download;

  return {
    async user() {
      const u = await call<{ username: string; type: string; expiration: string }>("/user");
      if (u.type !== "premium") throw new Error("This Real-Debrid account has no premium time, so it can't stream.");
      const exp = Date.parse(u.expiration);
      return { name: u.username, premiumUntil: Number.isFinite(exp) ? exp : null };
    },
    async library() {
      const list = await call<RdTorrent[] | undefined>("/torrents?limit=200");
      return (list ?? []).map((t) => ({
        id: t.id,
        name: t.filename,
        bytes: t.bytes,
        status: status(t.status),
        progress: t.progress,
        added: Date.parse(t.added) || 0,
      }));
    },
    async files(id) {
      return filesOf(await call<RdInfo>(`/torrents/info/${id}`));
    },
    async playLink(file) {
      if (!file.link) throw new Error("Real-Debrid has not finished fetching this file yet.");
      return unrestrict(file.link);
    },
    async addMagnet(magnet) {
      const { id } = await call<{ id: string }>("/torrents/addMagnet", { form: { magnet } });
      // pick the video files (or everything when it can't tell yet)
      for (let i = 0; i < 10; i++) {
        const info = await call<RdInfo>(`/torrents/info/${id}`);
        if (info.status === "waiting_files_selection") {
          const vids = info.files.filter((f) => isVideo(f.path)).map((f) => f.id);
          await call(`/torrents/selectFiles/${id}`, { form: { files: vids.length ? vids.join(",") : "all" } });
          break;
        }
        if (info.status !== "magnet_conversion") break;
        await sleep(1500);
      }
      return id;
    },
    async remove(id) {
      await call(`/torrents/delete/${id}`, { method: "DELETE" });
    },
    async resolveTorrent(infoHash, fileIdx, fileName) {
      const { id } = await call<{ id: string }>("/torrents/addMagnet", { form: { magnet: `magnet:?xt=urn:btih:${infoHash}` } });
      let info = await call<RdInfo>(`/torrents/info/${id}`);
      for (let i = 0; i < 8 && info.status === "magnet_conversion"; i++) {
        await sleep(1500);
        info = await call<RdInfo>(`/torrents/info/${id}`);
      }
      if (info.status === "waiting_files_selection") {
        // the add-on's file: by name, else by its position (add-ons count from 0, Real-Debrid from 1), else the biggest video
        const vids = info.files.filter((f) => isVideo(f.path));
        const byName = fileName ? vids.find((f) => f.path.endsWith(fileName)) : undefined;
        const byIdx = fileIdx !== undefined ? vids.find((f) => f.id === fileIdx + 1) : undefined;
        const pick = byName ?? byIdx ?? [...vids].sort((a, b) => b.bytes - a.bytes)[0];
        await call(`/torrents/selectFiles/${id}`, { form: { files: pick ? String(pick.id) : "all" } });
        // a file Real-Debrid already has is "downloaded" within a moment
        for (let i = 0; i < 6; i++) {
          await sleep(1000);
          info = await call<RdInfo>(`/torrents/info/${id}`);
          if (info.status === "downloaded") break;
        }
      }
      if (info.status !== "downloaded") return { ready: false, progress: info.progress, libraryId: id };
      const files = filesOf(info);
      const file = (fileName ? files.find((f) => f.name === fileName) : undefined) ?? [...files].sort((a, b) => b.bytes - a.bytes)[0];
      if (!file?.link) return { ready: false, progress: info.progress, libraryId: id };
      return { ready: true, url: await unrestrict(file.link), name: file.name, libraryId: id };
    },
  };
}

// --- hooks -------------------------------------------------------------------------------

export function useLibrary(s: DebridSettings | null) {
  return useQuery({
    queryKey: ["debrid-library", s?.service, s?.token.slice(-6)],
    enabled: s !== null,
    queryFn: async () => {
      const hidden = hiddenIds();
      return (await debridClient(s as DebridSettings).library()).filter((t) => !hidden.has(t.id));
    },
    staleTime: 15_000,
    refetchInterval: (q) => (q.state.data?.some((t) => t.status === "downloading" || t.status === "queued") ? 10_000 : false),
  });
}

export function useLibraryFiles(s: DebridSettings | null, id: string | null) {
  return useQuery({
    queryKey: ["debrid-files", s?.service, id],
    enabled: s !== null && id !== null,
    queryFn: () => debridClient(s as DebridSettings).files(id as string),
  });
}

export function fmtSize(bytes: number): string {
  if (!bytes) return "";
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}
