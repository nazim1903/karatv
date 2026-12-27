/**
 * Reads an XMLTV guide (the free public guides) into a small table: for every way a channel can
 * be named (its guide id and its display names, simplified by guideKey), its programmes from a
 * few hours ago to about a day and a half ahead. Runs in a background worker.
 */
export type GuideProgramme = { title: string; start: number; end: number; description: string };
export type GuideTable = Record<string, GuideProgramme[]>;

/** "TRT 1 HD", "TRT1.tr", "trt-1 uhd" -> "trt1": how channel names are compared */
export function guideKey(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/\.[a-z]{2}$/, "")
    .replace(/\b(hd|fhd|uhd|4k|sd|tr|tv|raw|backup|yedek)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

/** "20261205053000 +0300" -> time */
function xmltvTime(s: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-])?(\d{2})?(\d{2})?/.exec(s);
  if (!m) return NaN;
  const utc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  const off = m[7] ? (m[7] === "-" ? -1 : 1) * (+(m[8] ?? 0) * 60 + +(m[9] ?? 0)) * 60_000 : 0;
  return utc - off;
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "";

export function parseXmltv(xml: string, now: number, into: GuideTable = {}): GuideTable {
  const from = now - 4 * 3600_000;
  const to = now + 36 * 3600_000;
  // programmes per guide channel id
  const byId = new Map<string, GuideProgramme[]>();
  const progRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g;
  for (let m = progRe.exec(xml); m; m = progRe.exec(xml)) {
    const tag = m[1]!;
    const start = xmltvTime(attr(tag, "start"));
    const end = xmltvTime(attr(tag, "stop"));
    if (!(end > from && start < to && end > start)) continue;
    const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/.exec(m[2]!)?.[1] ?? "");
    if (!title) continue;
    const desc = decode(/<desc[^>]*>([\s\S]*?)<\/desc>/.exec(m[2]!)?.[1] ?? "");
    const id = decode(attr(tag, "channel"));
    let list = byId.get(id);
    if (!list) byId.set(id, (list = []));
    list.push({ title, start, end, description: desc.length > 300 ? `${desc.slice(0, 297)}…` : desc });
  }
  const add = (key: string, list: GuideProgramme[]) => {
    if (key && !into[key]) into[key] = list;
  };
  for (const [id, list] of byId) {
    list.sort((a, b) => a.start - b.start);
    add(guideKey(id), list);
  }
  // the channels' display names too ("TRT 1 HD")
  const chRe = /<channel\b([^>]*)>([\s\S]*?)<\/channel>/g;
  for (let m = chRe.exec(xml); m; m = chRe.exec(xml)) {
    const list = byId.get(decode(attr(m[1]!, "id")));
    if (!list) continue;
    for (const d of m[2]!.matchAll(/<display-name[^>]*>([\s\S]*?)<\/display-name>/g)) add(guideKey(decode(d[1]!)), list);
  }
  return into;
}
