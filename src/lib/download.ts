/**
 * A text file from any address (a playlist, a TV guide). Inside the app, the app downloads and
 * unpacks it (a web page may not read most sites) and keeps the last copy; elsewhere a plain fetch.
 */
type Reply = { path?: string; error?: string };
type Bridge = { download?(id: string, url: string, maxAgeMin: number): void };

let nextId = 0;
const waiting = new Map<string, (r: Reply) => void>();

export async function downloadText(url: string, maxAgeMin: number): Promise<string> {
  const w = window as unknown as { KaraTVNative?: Bridge; __karatvGuide?: (id: string, r: Reply) => void };
  if (w.KaraTVNative?.download) {
    w.__karatvGuide ??= (id, r) => {
      waiting.get(id)?.(r);
      waiting.delete(id);
    };
    const id = String(++nextId);
    const path = await new Promise<string>((resolve, reject) => {
      waiting.set(id, (r) => (r.path ? resolve(r.path) : reject(new Error(r.error ?? "download failed"))));
      w.KaraTVNative?.download?.(id, url, maxAgeMin);
    });
    return (await fetch(path)).text();
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`status ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  return new TextDecoder().decode(buf);
}
