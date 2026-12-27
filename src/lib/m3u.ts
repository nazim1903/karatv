import { downloadText } from "./download";

/**
 * Plain M3U playlists: a text file with a name, a logo, a group and an address per channel.
 * Films and episodes can be in it too (their address ends in a video file name).
 */
export type M3uKind = "live" | "film" | "episode";
export type M3uItem = {
  /** a number made from the address, so favourites and history survive a new copy of the list */
  id: number;
  kind: M3uKind;
  name: string;
  logo: string | null;
  group: string;
  epgId: string | null;
  url: string;
  ext: string;
  show?: string;
  season?: number;
  episode?: number;
};
export type M3u = { items: M3uItem[]; guides: string[] };

const VIDEO = /\.(mp4|mkv|avi|mov|m4v|webm|wmv|flv|mpg|mpeg)$/i;

/** 53-bit hash (cyrb53): the same text always gives the same number. */
export function hashId(s: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** The name comes after the first comma that is not inside quotes. */
function splitInfo(line: string): { attrs: string; name: string } {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === "," && !quoted) return { attrs: line.slice(0, i), name: line.slice(i + 1).trim() };
  }
  return { attrs: line, name: "" };
}
const attr = (s: string, key: string) => new RegExp(`(?:^|\\s)${key}="([^"]*)"`, "i").exec(s)?.[1]?.trim() ?? "";

export function parseM3u(text: string): M3u {
  const items: M3uItem[] = [];
  const guides = new Set<string>();
  const seen = new Set<number>();
  let info: { attrs: string; name: string } | null = null;
  let group = "";
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTM3U/i.test(line)) {
      for (const g of `${attr(line, "x-tvg-url")},${attr(line, "url-tvg")}`.split(",")) if (/^https?:\/\//i.test(g.trim())) guides.add(g.trim());
    } else if (/^#EXTINF/i.test(line)) {
      info = splitInfo(line);
      group = attr(info.attrs, "group-title");
    } else if (/^#EXTGRP:/i.test(line)) {
      group ||= line.slice(8).trim();
    } else if (!line.startsWith("#")) {
      if (info && /^https?:\/\//i.test(line)) {
        // some lists add "|User-Agent=…" to the address
        const url = line.split("|")[0] as string;
        const id = hashId(url);
        const name = info.name || attr(info.attrs, "tvg-name") || "Channel";
        if (!seen.has(id)) {
          seen.add(id);
          let path = "";
          try {
            path = new URL(url).pathname;
          } catch {
            /* an odd address: treat it as a channel */
          }
          const logo = attr(info.attrs, "tvg-logo");
          const ep = /^(.*?)[\s._-]*\bS(\d{1,2})[\s._-]*E(\d{1,3})\b/i.exec(name);
          const video = VIDEO.exec(path);
          items.push({
            id, name, url,
            kind: !video ? "live" : ep?.[1] ? "episode" : "film",
            logo: /^https?:\/\//i.test(logo) ? logo : null,
            group: group || "All",
            epgId: attr(info.attrs, "tvg-id") || attr(info.attrs, "tvg-name") || null,
            ext: (video?.[1] ?? "").toLowerCase(),
            ...(video && ep?.[1] ? { show: ep[1].trim(), season: Number(ep[2]), episode: Number(ep[3]) } : {}),
          });
        }
      }
      info = null;
      group = "";
    }
  }
  return { items, guides: [...guides] };
}

const DAY_MIN = 24 * 60;
let kept: { url: string; at: number; list: Promise<M3u> } | null = null;

/** The playlist, read once a day (and again when it is checked in Settings). */
export function loadM3u(url: string, fresh = false): Promise<M3u> {
  if (!fresh && kept?.url === url && Date.now() - kept.at < DAY_MIN * 60_000) return kept.list;
  const list = downloadText(url, fresh ? 0 : DAY_MIN).then((text) => {
    const m = parseM3u(text);
    if (m.items.length === 0) throw new Error("There are no channels in this playlist.");
    return m;
  });
  const mine = { url, at: Date.now(), list };
  kept = mine;
  list.catch(() => {
    if (kept === mine) kept = null;
  });
  return list;
}
