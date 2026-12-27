import { guideFor } from "./guide";
export const GROUPS = ["News", "Sport", "Kids", "Movies", "Music", "Documentary", "Entertainment"] as const;
export type Group = (typeof GROUPS)[number];

export type Channel = {
  id: string; number: number; name: string; short: string; group: string; hue: number;
  /** Real channels from the provider: */
  logo?: string | null; streamId?: number; url?: string; epgId?: string | null; groupId?: string;
};
export type Programme = { title: string; start: number; end: number; description: string };

const raw: [string, string, Group, number][] = [
  ["World News 24", "WN", "News", 250], ["Metro News", "MN", "News", 220], ["Business Now", "BN", "News", 200], ["Global Report", "GR", "News", 265],
  ["Sport One", "S1", "Sport", 145], ["Arena HD", "AR", "Sport", 30], ["Goal TV", "GT", "Sport", 130], ["Motor Max", "MM", "Sport", 20],
  ["Kiddo", "KD", "Kids", 90], ["Cartoon Planet", "CP", "Kids", 60], ["Little Stars", "LS", "Kids", 320],
  ["Cinema Max", "CM", "Movies", 0], ["Classic Reel", "CR", "Movies", 40], ["Action+", "A+", "Movies", 15], ["Drama Box", "DB", "Movies", 340],
  ["Hits TV", "HT", "Music", 300], ["Jazz Lounge", "JL", "Music", 280], ["Beat Box", "BB", "Music", 310],
  ["Wild Earth", "WE", "Documentary", 140], ["History Vault", "HV", "Documentary", 50], ["Science Lab", "SL", "Documentary", 190],
  ["Prime One", "P1", "Entertainment", 270], ["Comedy Plus", "C+", "Entertainment", 75], ["Reality Hub", "RH", "Entertainment", 350],
];

export const CHANNELS: Channel[] = raw.map(([name, short, group, hue], i) => ({
  id: `ch-${i + 1}`, number: i + 1, name, short, group, hue,
}));

const POOLS: Record<Group, string[]> = {
  News: ["Morning Headlines", "World Today", "Market Watch", "Live Briefing", "The Debate", "Evening News", "Weather Update", "Night Report"],
  Sport: ["Premier Football Live", "Match of the Week", "Tennis Highlights", "Formula Weekly", "Basketball Tonight", "Sports Desk", "Golf Classics", "Boxing Night"],
  Kids: ["Bluey Adventures", "Space Cadets", "Puzzle Pals", "Dino Friends", "Story Time", "Robot Rescue", "Ocean Explorers", "Sing Along"],
  Movies: ["The Last Horizon", "Midnight Express", "City of Echoes", "Silver Lining", "Night Runner", "The Quiet Coast", "Iron Valley", "Lost in Rome"],
  Music: ["Top 40 Countdown", "Live Sessions", "Jazz at Night", "Classic Hits", "Unplugged", "Dance Floor", "Rock Legends", "Chill Mix"],
  Documentary: ["Planet Wild", "Ancient Empires", "Inside the Machine", "Deep Ocean", "The Cosmos", "Hidden Cities", "Wild Africa", "Great Inventions"],
  Entertainment: ["Quiz Masters", "Late Show", "Bake It Off", "Family Fortunes", "Comedy Hour", "Dream Homes", "Talent Stage", "Weekend Live"],
};
const DESCS = [
  "The latest stories and analysis, live from the studio.",
  "An unmissable episode packed with surprises.",
  "Sit back and enjoy the best of tonight's line-up.",
  "Experts and guests dive into the big questions.",
];
const DURATIONS = [30, 60, 45, 90, 30, 60, 120, 45];
const MIN = 60_000;

export function dayStart(now: number) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function getSchedule(ch: Channel, now: number): Programme[] {
  // real channels: the free TV guide (empty when it doesn't have the channel)
  if (ch.streamId !== undefined) return guideFor(ch);
  const pool = POOLS[ch.group as Group] ?? POOLS.Entertainment;
  const out: Programme[] = [];
  let t = dayStart(now) - 3 * 60 * MIN;
  let i = ch.number;
  const end = dayStart(now) + 27 * 60 * MIN;
  while (t < end) {
    const dur = DURATIONS[i % DURATIONS.length] ?? 30;
    out.push({ title: pool[i % pool.length] ?? "Programme", start: t, end: t + dur * MIN, description: DESCS[i % DESCS.length] ?? "" });
    t += dur * MIN;
    i++;
  }
  return out;
}

export function getNowNext(ch: Channel, now: number) {
  const s = getSchedule(ch, now);
  const idx = s.findIndex((p) => p.start <= now && p.end > now);
  const cur = s[idx];
  return { now: cur, next: s[idx + 1], progress: cur ? (now - cur.start) / (cur.end - cur.start) : 0 };
}

export function fmtTime(t: number) {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export type Title = {
  id: string; kind: "film" | "series"; title: string; year: number; genre: string; rating: string;
  runtime: string; hue: number; description: string; progress?: number; episode?: string;
};

export const TITLES: Title[] = [
  { id: "t-1", kind: "film", title: "The Last Horizon", year: 2024, genre: "Sci-Fi", rating: "12", runtime: "2h 08m", hue: 230, description: "A crew on the edge of the solar system receives a signal that should not exist.", progress: 0.42 },
  { id: "t-2", kind: "series", title: "Harbour Lights", year: 2023, genre: "Drama", rating: "15", runtime: "3 seasons", hue: 200, description: "Secrets surface in a small fishing town when a storm washes up a stranger.", progress: 0.7, episode: "S2 E4" },
  { id: "t-3", kind: "film", title: "Night Runner", year: 2022, genre: "Action", rating: "15", runtime: "1h 54m", hue: 10, description: "A courier has one night to cross a city that wants her stopped.", progress: 0.15 },
  { id: "t-4", kind: "series", title: "The Bakery", year: 2025, genre: "Comedy", rating: "PG", runtime: "2 seasons", hue: 60, description: "Three siblings inherit their grandmother's chaotic neighbourhood bakery.", progress: 0.3, episode: "S1 E7" },
  { id: "t-5", kind: "film", title: "Silver Lining", year: 2021, genre: "Romance", rating: "12", runtime: "1h 47m", hue: 330, description: "Two strangers keep meeting on the same delayed train." },
  { id: "t-6", kind: "series", title: "Deep Signal", year: 2024, genre: "Thriller", rating: "15", runtime: "1 season", hue: 170, description: "An underwater research base goes silent, and the rescue team is not alone." },
  { id: "t-7", kind: "film", title: "Iron Valley", year: 2020, genre: "Western", rating: "15", runtime: "2h 15m", hue: 35, description: "A retired sheriff returns to settle one last debt." },
  { id: "t-8", kind: "series", title: "Little Giants", year: 2025, genre: "Family", rating: "U", runtime: "4 seasons", hue: 110, description: "A kids' football team with big dreams and no budget." },
  { id: "t-9", kind: "film", title: "City of Echoes", year: 2023, genre: "Mystery", rating: "12", runtime: "1h 58m", hue: 270, description: "A sound engineer hears a crime hidden in an old recording." },
  { id: "t-10", kind: "series", title: "Empire of Sand", year: 2022, genre: "History", rating: "15", runtime: "2 seasons", hue: 45, description: "The rise and fall of a desert dynasty, told by those who served it." },
  { id: "t-11", kind: "film", title: "Lost in Rome", year: 2019, genre: "Comedy", rating: "PG", runtime: "1h 36m", hue: 20, description: "A tour guide loses her group, her phone and possibly her heart." },
  { id: "t-12", kind: "series", title: "Orbit", year: 2024, genre: "Sci-Fi", rating: "12", runtime: "1 season", hue: 250, description: "Life aboard the first commercial space station." },
];

export const FAVOURITE_IDS = ["ch-1", "ch-5", "ch-12", "ch-9", "ch-19", "ch-16"];

export const channelById = (id: string) => CHANNELS.find((c) => c.id === id);
export const titleById = (id: string) => TITLES.find((t) => t.id === id);
