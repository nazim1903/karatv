import { debridClient, type DebridSettings, type LibraryFile, type LibraryItem } from "./debrid";
import { parseName, type Look } from "./debrid-meta";

const extOf = (s: string) => /\.([a-z0-9]{2,4})$/i.exec(s)?.[1]?.toLowerCase() ?? "mp4";

/** "Show · S1 E3", or the film's name. */
export function fileTitle(item: LibraryItem, file: LibraryFile, look: Look | null | undefined): string {
  const p = parseName(file.name);
  const base = look?.name ?? parseName(item.name).title;
  return p.season !== undefined && p.episode !== undefined ? `${base} · S${p.season} E${p.episode}` : base;
}

/** Episodes in order (S1E1, S1E2…), anything unnamed by file name. */
export function sortFiles(files: LibraryFile[]): LibraryFile[] {
  return [...files].sort((a, b) => {
    const x = parseName(a.name), y = parseName(b.name);
    return (x.season ?? 0) - (y.season ?? 0) || (x.episode ?? 0) - (y.episode ?? 0) || a.name.localeCompare(b.name);
  });
}

/** Subtitles by IMDb number when the name was recognised, else by name / year. */
function subsFor(item: LibraryItem, file: LibraryFile, look: Look | null | undefined) {
  const t = parseName(item.name), f = parseName(file.name);
  const type = t.kind === "series" || f.episode !== undefined ? ("series" as const) : ("movie" as const);
  const season = f.season ?? t.season, episode = f.episode ?? t.episode;
  return {
    subs: {
      type,
      ...(look?.imdb ? { imdb: look.imdb } : { name: look?.name ?? t.title }),
      ...((look?.year ?? t.year) ? { year: look?.year ?? t.year } : {}),
      ...(type === "series" ? { season: season ?? 1, episode: episode ?? 1 } : {}),
    },
  };
}

/** What the player needs to open one debrid file. */
export async function playTarget(s: DebridSettings, item: LibraryItem, file: LibraryFile, look: Look | null | undefined) {
  const url = await debridClient(s).playLink(file);
  return {
    to: "/play/$id" as const,
    params: { id: `dl-${item.id}-${file.id}` },
    search: { ext: extOf(file.name), title: fileTitle(item, file, look), url, ...(look?.poster ? { poster: look.poster } : {}), ...subsFor(item, file, look) },
  };
}
