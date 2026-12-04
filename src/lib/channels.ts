import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { CHANNELS, GROUPS, type Channel } from "./data";
import {
  type Account,
  groupCountry,
  groupLabel,
  isDefaultGroup,
  liveChannels,
  savedAccount,
  shortEpg,
  type ShortProgramme,
} from "./xtream";

/**
 * The channels every screen shows: the provider's channels in the groups chosen on the device
 * (the Turkish ones until the user picks), or the sample channels until a playlist link is
 * saved. The whole list is kept on the device for a day, so the app opens straight away; it
 * refreshes in the background after that.
 */

const CACHE_KEY = "sofatv-live-cache-v4";
const GROUPS_KEY = "sofatv-groups";
const DAY = 24 * 60 * 60_000;

export type ChannelList = {
  /** "sample" until a playlist is saved; "live" once the provider's channels are in */
  source: "sample" | "live";
  channels: Channel[];
  groups: string[];
  loading: boolean;
  error: string | null;
  account: Account | null;
};

function hueOf(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/** "TRT 1 HD" -> "TRT1", "Show TV" -> "SHOW", "A Haber" -> "AH" */
function shortName(name: string): string {
  const words = name.replace(/\b(HD|UHD|FHD|SD|4K|TV)\b/gi, "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return name.slice(0, 3).toUpperCase();
  const first = words[0] ?? "";
  if (first.length <= 2 && words[1]) return (first + (words[1][0] ?? "")).toUpperCase();
  return first.slice(0, 4).toUpperCase();
}

export type GroupInfo = { id: string; name: string; label: string; country: string; count: number };
type Cached = { at: number; key: string; groups: GroupInfo[]; channels: Channel[] };

function accountKey(a: Account) {
  return `${a.base}|${a.username}`;
}

function readCache(a: Account): Cached | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as Cached | null;
    return c && c.key === accountKey(a) ? c : null;
  } catch {
    return null;
  }
}

async function fetchChannels(a: Account): Promise<Cached> {
  const { groups, channels } = await liveChannels(a);
  const names = new Map(groups.map((g) => [g.id, groupLabel(g.name)]));
  const counts = new Map<string, number>();
  for (const c of channels) counts.set(c.groupId, (counts.get(c.groupId) ?? 0) + 1);
  const list: Channel[] = channels.map((c, i) => ({
    id: `live-${c.streamId}`,
    number: i + 1,
    name: c.name,
    short: shortName(c.name),
    group: names.get(c.groupId) ?? "Other",
    groupId: c.groupId,
    hue: hueOf(c.name),
    logo: c.logo,
    streamId: c.streamId,
    epgId: c.epgId,
  }));
  const info: GroupInfo[] = groups.map((g) => ({
    id: g.id,
    name: g.name,
    label: names.get(g.id) ?? g.name,
    country: groupCountry(g.name),
    count: counts.get(g.id) ?? 0,
  }));
  const cached: Cached = { at: Date.now(), key: accountKey(a), groups: info, channels: list };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cached));
  } catch {
    /* full storage: just don't keep it */
  }
  return cached;
}

/** The saved login; changes when Settings saves a new link. Null on the server and until set. */
export function useAccount(): Account | null {
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => {
    const read = () => setAccount(savedAccount());
    read();
    window.addEventListener("sofatv-settings", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("sofatv-settings", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return account;
}

/** Live TV, films and series each have their own group choice. */
export type GroupKind = "live" | "films" | "series";
const groupsKey = (kind: GroupKind) => (kind === "live" ? GROUPS_KEY : `${GROUPS_KEY}-${kind}`);

/** The groups picked on the device (their ids), or null when the user never picked. */
function savedGroups(kind: GroupKind): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(groupsKey(kind)) ?? "null") as unknown;
    return Array.isArray(v) ? v.map(String) : null;
  } catch {
    return null;
  }
}

export function saveGroups(ids: string[], kind: GroupKind = "live"): void {
  localStorage.setItem(groupsKey(kind), JSON.stringify(ids));
  window.dispatchEvent(new Event("sofatv-groups"));
}

export function useGroupChoice(kind: GroupKind = "live"): string[] | null {
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    const read = () => setIds(savedGroups(kind));
    read();
    window.addEventListener("sofatv-groups", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("sofatv-groups", read);
      window.removeEventListener("storage", read);
    };
  }, [kind]);
  return ids;
}

/**
 * Which groups are on: the saved choice, or by default the Turkish ones (live TV), and for
 * films and series the Turkish and general ones ("●| NETFLIX", "PAZARTESI DIZILERI"…), since
 * the provider files Turkish series there.
 */
export function chosenGroupIds(all: { id: string; name: string }[], choice: string[] | null, kind: GroupKind = "live"): Set<string> {
  if (choice) return new Set(choice);
  const byDefault = kind === "live" ? isDefaultGroup : (name: string) => ["TR", "Other"].includes(groupCountry(name));
  return new Set(all.filter((g) => byDefault(g.name)).map((g) => g.id));
}

/** Every group the provider has (for the Channel groups page), with the loading state. */
export function useAllGroups() {
  const account = useAccount();
  const query = useLiveQuery(account);
  return { account, groups: query.data?.groups ?? [], loading: query.isPending && account !== null, error: query.error };
}

function useLiveQuery(account: Account | null) {
  return useQuery({
    queryKey: ["live-channels", account ? accountKey(account) : "none"],
    enabled: account !== null,
    queryFn: () => fetchChannels(account as Account),
    initialData: () => (account ? (readCache(account) ?? undefined) : undefined),
    initialDataUpdatedAt: () => (account ? readCache(account)?.at : undefined),
    staleTime: DAY,
    gcTime: Infinity,
    retry: 1,
  });
}

export function useChannels(): ChannelList {
  const account = useAccount();
  const query = useLiveQuery(account);
  const choice = useGroupChoice();
  const data = query.data;
  // only the chosen groups, in the provider's order, numbered 1, 2, 3… as shown
  const shown = useMemo(() => {
    if (!data) return { channels: [] as Channel[], groups: [] as string[] };
    const on = chosenGroupIds(data.groups, choice);
    const groups = data.groups.filter((g) => on.has(g.id) && g.count > 0);
    const channels = data.channels.filter((c) => c.groupId !== undefined && on.has(c.groupId)).map((c, i) => ({ ...c, number: i + 1 }));
    return { channels, groups: groups.map((g) => g.label) };
  }, [data, choice]);
  if (!account) {
    return { source: "sample", channels: CHANNELS, groups: [...GROUPS], loading: false, error: null, account: null };
  }
  return {
    source: "live",
    channels: shown.channels,
    groups: shown.groups,
    loading: query.isPending,
    error: query.error ? (query.error instanceof Error ? query.error.message : "The channels could not load.") : null,
    account,
  };
}

/** Now and next for one real channel; refreshed every few minutes while shown. */
export function useNowNext(account: Account | null, ch: Channel | undefined) {
  const streamId = ch?.streamId;
  return useQuery({
    queryKey: ["short-epg", streamId],
    enabled: account !== null && streamId !== undefined,
    queryFn: () => shortEpg(account as Account, streamId as number),
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    retry: 0,
  });
}

/** Pick the programme on now and the next one out of a short guide. */
export function nowNextOf(list: ShortProgramme[] | undefined, now: number) {
  const items = list ?? [];
  const i = items.findIndex((p) => p.start <= now && p.end > now);
  const cur = i >= 0 ? items[i] : undefined;
  const next = i >= 0 ? items[i + 1] : items.find((p) => p.start > now);
  return { now: cur, next, progress: cur ? (now - cur.start) / (cur.end - cur.start) : 0 };
}
