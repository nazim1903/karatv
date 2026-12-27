import { loadM3u } from "./m3u";

/**
 * The IPTV provider (an "Xtream Codes" panel), talked to straight from the app.
 *
 * The playlist link the provider gives out looks like
 *   http://host/get.php?username=U&password=P&type=m3u_plus
 * and the same login opens the panel's API (player_api.php), which lists the channels by
 * group far faster than the 20 MB M3U file. The login only ever lives on the device
 * (localStorage), never in the code or on GitHub.
 *
 * Any other link is read as a plain M3U playlist (src/lib/m3u.ts): the account then has `m3u`.
 */

export type Account = { base: string; username: string; password: string; m3u?: string };

export type AccountInfo = {
  status: string;
  expires: number | null;
  maxConnections: number;
  activeConnections: number;
  /** how many channels and films a plain playlist has */
  titles?: number;
};

export type LiveChannel = {
  streamId: number;
  name: string;
  logo: string | null;
  groupId: string;
  epgId: string | null;
  /** its own address (M3U playlists) */
  url?: string;
};

export type LiveGroup = { id: string; name: string };

export type ShortProgramme = { title: string; description: string; start: number; end: number };

const SETTINGS_KEY = "sofatv-settings";

/** Read "http://host/get.php?username=…&password=…" (or any link carrying those) into a login. */
export function parsePlaylistLink(link: string): Account | null {
  try {
    const url = new URL(link.trim());
    const username = url.searchParams.get("username");
    const password = url.searchParams.get("password");
    if (!username || !password || !/^https?:$/.test(url.protocol)) return null;
    return { base: url.origin, username, password };
  } catch {
    return null;
  }
}

/** The same link read as a plain M3U playlist. */
function m3uAccount(link: string): Account | null {
  try {
    const url = new URL(link.trim());
    return /^https?:$/.test(url.protocol) ? { base: url.origin, username: "", password: "", m3u: link.trim() } : null;
  } catch {
    return null;
  }
}

/**
 * Try a link: with username= and password= as a provider login, anything else (or when the
 * provider has no login service) as an M3U playlist.
 */
export async function connect(link: string): Promise<{ account: Account; info: AccountInfo }> {
  const login = parsePlaylistLink(link);
  const list = m3uAccount(link);
  if (!list) throw new Error("That doesn't look like a playlist link. It should start with http:// or https://");
  if (login) {
    try {
      return { account: login, info: await accountInfo(login) };
    } catch (e) {
      if (e instanceof RefusedError) throw e;
      return { account: list, info: await accountInfo(list) };
    }
  }
  return { account: list, info: await accountInfo(list) };
}

export function savedPlaylistLink(): string {
  if (typeof localStorage === "undefined") return "";
  try {
    return (JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as { playlist?: string }).playlist ?? "";
  } catch {
    return "";
  }
}

export function savePlaylistLink(playlist: string, m3u = false): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ playlist, epg: "", ...(m3u ? { m3u } : {}) }));
  window.dispatchEvent(new Event("sofatv-settings"));
}

export function savedAccount(): Account | null {
  const link = savedPlaylistLink();
  if (!link) return null;
  const { m3u } = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as { m3u?: boolean };
  return m3u ? m3uAccount(link) : parsePlaylistLink(link);
}

function api(account: Account, action?: string, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams({ username: account.username, password: account.password, ...extra });
  if (action) q.set("action", action);
  return `${account.base}/player_api.php?${q.toString()}`;
}

async function getJson<T>(url: string, timeoutMs = 30_000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`The provider answered ${res.status}.`);
  return (await res.json()) as T;
}

/** The provider answered, and said no. */
export class RefusedError extends Error {}

export async function accountInfo(account: Account): Promise<AccountInfo> {
  if (account.m3u) {
    try {
      const { items } = await loadM3u(account.m3u, true);
      return { status: "Active", expires: null, maxConnections: 0, activeConnections: 0, titles: items.length };
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("There are no")) throw e;
      throw new Error("The playlist could not be read. Check the link and try again.");
    }
  }
  const d = await getJson<{ user_info?: Record<string, unknown> }>(api(account), 20_000);
  const u = d.user_info;
  if (!u || Number(u["auth"] ?? 0) !== 1) throw new RefusedError("The provider did not accept this login.");
  const exp = Number(u["exp_date"]);
  return {
    status: String(u["status"] ?? "Unknown"),
    expires: Number.isFinite(exp) && exp > 0 ? exp * 1000 : null,
    maxConnections: Number(u["max_connections"] ?? 1) || 1,
    activeConnections: Number(u["active_cons"] ?? 0) || 0,
  };
}

/** The country code in front of a group name: "TR| SPOR" -> "TR". Groups without one -> "Other". */
export function groupCountry(name: string): string {
  const m = /^\s*([A-Z]{2,4})\s*([|:])/i.exec(name);
  const code = m?.[1]?.toUpperCase();
  // "UK: Sport" is a country, "Kids: Films" is not
  return code && (m?.[2] === "|" || code in COUNTRY_NAMES) ? code : "Other";
}

export const COUNTRY_NAMES: Record<string, string> = {
  TR: "Türkiye", DE: "Germany", UK: "United Kingdom", US: "USA", FR: "France", IT: "Italy", ES: "Spain",
  NL: "Netherlands", BE: "Belgium", CH: "Switzerland", AT: "Austria", PL: "Poland", RU: "Russia", UA: "Ukraine",
  GR: "Greece", RO: "Romania", BG: "Bulgaria", EY: "Ex-Yugoslavia", AL: "Albania", AR: "Arabic", IN: "India",
  PK: "Pakistan", NO: "Norway", SE: "Sweden", DK: "Denmark", FI: "Finland", PT: "Portugal", HU: "Hungary",
  CZ: "Czechia", SK: "Slovakia", KU: "Kurdish", AZ: "Azerbaijan", IR: "Iran", CA: "Canada", AU: "Australia",
  EXYU: "Ex-Yugoslavia", JP: "Japan", Other: "General",
};

/** All the provider's live groups and channels; which ones show is chosen on the device. */
export async function liveChannels(account: Account): Promise<{ groups: LiveGroup[]; channels: LiveChannel[] }> {
  if (account.m3u) {
    const live = (await loadM3u(account.m3u)).items.filter((i) => i.kind === "live");
    return {
      groups: [...new Set(live.map((i) => i.group))].map((g) => ({ id: g, name: g })),
      channels: live.map((i) => ({ streamId: i.id, name: i.name, logo: i.logo, groupId: i.group, epgId: i.epgId, url: i.url })),
    };
  }
  const [cats, streams] = await Promise.all([
    getJson<{ category_id: string; category_name: string }[]>(api(account, "get_live_categories")),
    getJson<Record<string, unknown>[]>(api(account, "get_live_streams"), 90_000),
  ]);
  const groups = cats.map((c) => ({ id: String(c.category_id), name: c.category_name }));
  const wanted = new Set(groups.map((g) => g.id));
  const channels = streams
    .filter((s) => wanted.has(String(s["category_id"])))
    .map((s) => ({
      streamId: Number(s["stream_id"]),
      // "DE| SPORT 1 HD" -> "SPORT 1 HD": the group already says which country
      name: String(s["name"] ?? "").replace(/^\s*[A-Z]{2,4}\s*[|:]\s*/i, "").trim(),
      logo: typeof s["stream_icon"] === "string" && /^https?:\/\//.test(s["stream_icon"]) ? s["stream_icon"] : null,
      groupId: String(s["category_id"]),
      epgId: typeof s["epg_channel_id"] === "string" && s["epg_channel_id"] ? s["epg_channel_id"] : null,
    }))
    .filter((c) => Number.isFinite(c.streamId) && c.name);
  // keep the provider's own order: by group as listed, then as the channels came
  const order = new Map(groups.map((g, i) => [g.id, i]));
  channels.sort((a, b) => (order.get(a.groupId) ?? 0) - (order.get(b.groupId) ?? 0));
  return { groups, channels };
}

function fromBase64(s: unknown): string {
  if (typeof s !== "string" || !s) return "";
  try {
    const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes).trim();
  } catch {
    return s;
  }
}

/** What's on now and next for one channel (the panel's short guide). Empty when it has none. */
export async function shortEpg(account: Account, streamId: number): Promise<ShortProgramme[]> {
  if (account.m3u) return [];
  const d = await getJson<{ epg_listings?: Record<string, unknown>[] }>(
    api(account, "get_short_epg", { stream_id: String(streamId), limit: "4" }),
    15_000,
  );
  return (d.epg_listings ?? [])
    .map((p) => ({
      title: fromBase64(p["title"]),
      description: fromBase64(p["description"]),
      start: Number(p["start_timestamp"]) * 1000,
      end: Number(p["stop_timestamp"]) * 1000,
    }))
    .filter((p) => p.title && Number.isFinite(p.start) && Number.isFinite(p.end) && p.end > p.start)
    .sort((a, b) => a.start - b.start);
}

export function liveStreamUrl(account: Account, streamId: number, format: "m3u8" | "ts" = "m3u8"): string {
  const u = encodeURIComponent(account.username);
  const p = encodeURIComponent(account.password);
  return `${account.base}/live/${u}/${p}/${streamId}.${format}`;
}

/** "DE| SPORTS HD" -> "DE · Sports HD"; the capitals of Turkish names get their own letters back. */
const GROUP_WORDS: Record<string, string> = {
  COCUK: "Çocuk", MUZIK: "Müzik", EKONOMI: "Ekonomi", HABER: "Haber", BELGESEL: "Belgesel",
  SINEMA: "Sinema", SPOR: "Spor", ULUSAL: "Ulusal", YEREL: "Yerel", DIN: "Din", SERIES: "Diziler",
  SSPORT: "S Sport", BEINSPORTS: "beIN Sports", EXXEN: "Exxen", RADIO: "Radyo", DIZI: "Dizi",
};
export function groupLabel(name: string): string {
  const country = groupCountry(name);
  const label = groupWords(name);
  return country === "Other" ? label : `${country} · ${label}`;
}

/** The names of the groups on show: the country is left out when they are all from the same one. */
export function groupLabels(names: string[]): Map<string, string> {
  const countries = new Set(names.map(groupCountry).filter((c) => c !== "Other"));
  return new Map(names.map((n) => [n, countries.size > 1 ? groupLabel(n) : groupWords(n)]));
}

function groupWords(name: string): string {
  const country = groupCountry(name);
  return name
    .replace(country === "Other" ? /^\s*●\s*\|\s*/ : /^\s*[A-Z]{2,4}\s*[|:]\s*/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const known = country === "TR" ? GROUP_WORDS[w.toUpperCase()] : undefined;
      if (known) return known;
      if (/^(HD|UHD|FHD|SD|4K|TV|TR|DE|UK|US)$/i.test(w) || /[a-z]/.test(w)) return w;
      // plain lower case: the provider writes "I" for both i and ı, and i is far more common
      return w.charAt(0) + w.slice(1).toLowerCase();
    })
    .join(" ");
}
