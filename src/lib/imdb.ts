/**
 * IMDb numbers for provider titles (the subtitle search knows titles by them). The provider gives
 * TMDB numbers, so titles are matched through Stremio's free catalog (Cinemeta): search by name,
 * then confirm by TMDB number / year.
 */

const CINEMETA = "https://v3-cinemeta.strem.io";

async function getJson<T>(url: string, timeoutMs = 20_000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`It answered ${res.status}.`);
  return (await res.json()) as T;
}

/** What to look up: a film, or one episode of a series. */
export type TitleRef = { type: "movie" | "series"; name: string; year?: number; tmdb?: string; season?: number; episode?: number };

type Meta = { id: string; name: string; releaseInfo?: string; moviedb_id?: number };

/** The IMDb number for a provider title, or null when Cinemeta doesn't know it. */
export async function findImdb(t: Pick<TitleRef, "type" | "name" | "year" | "tmdb">, otherName?: string): Promise<string | null> {
  const names = [...new Set([t.name, otherName].filter((n): n is string => !!n && n.trim().length > 0))];
  const found: Meta[] = [];
  for (const n of names) {
    const r = await getJson<{ metas?: Meta[] }>(`${CINEMETA}/catalog/${t.type}/top/search=${encodeURIComponent(n)}.json`).catch(() => ({ metas: [] }));
    for (const m of r.metas ?? []) if (m.id.startsWith("tt") && !found.some((f) => f.id === m.id)) found.push(m);
  }
  if (!found.length) return null;
  const yearOf = (m: Meta) => Number(/\d{4}/.exec(m.releaseInfo ?? "")?.[0]) || null;
  const close = t.year ? found.filter((m) => { const y = yearOf(m); return y !== null && Math.abs(y - (t.year as number)) <= 1; }) : found;
  // confirm by TMDB number when the provider gave one
  if (t.tmdb) {
    for (const m of (close.length ? close : found).slice(0, 4)) {
      const full = await getJson<{ meta?: Meta }>(`${CINEMETA}/meta/${t.type}/${m.id}.json`).catch(() => ({ meta: undefined }));
      if (full.meta?.moviedb_id && String(full.meta.moviedb_id) === t.tmdb) return m.id;
    }
  }
  const norm = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const exact = close.find((m) => names.some((n) => norm(n) === norm(m.name)));
  return (exact ?? close[0] ?? null)?.id ?? null;
}
