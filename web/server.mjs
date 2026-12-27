// KaraTV on the home server: serves the KaraTV screens on the home network (http://<server>:3010,
// the iPhone copy) and keeps the watch history every KaraTV shares (Fire Sticks, Windows app, iPhone).
//
//   POST /sync   {since, entries:[…]}  takes what changed on a device, answers what changed elsewhere
//   anything else                      the screens (web build in ./www)
//
// The history is kept in DATA/history.json: per film / episode where you stopped, and which you finished.
// Run: node server.mjs   (PORT, WWW, DATA to change the port / the folders)
import { createServer } from "node:http";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const PORT = Number(process.env.PORT ?? 3010);
const WWW = process.env.WWW ?? join(import.meta.dirname, "www");
const DATA = process.env.DATA ?? join(import.meta.dirname, "data");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
};

// so the iPhone's "Add to Home Screen" gives a full-screen app with the KaraTV icon
const HOME_SCREEN =
  '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="black"><meta name="apple-mobile-web-app-title" content="KaraTV">' +
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png">';

// the Fire Stick and Windows apps are pages from their own address: let them ask
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" };

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store", ...CORS });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 5_000_000) reject(new Error("too big"));
      else parts.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });

// --- the shared watch history -----------------------------------------------------------------

const FILE = join(DATA, "history.json");
const MAX_ENTRIES = 20_000;
const GONE_DAYS = 60;
/** {rev, entries: {key: {...entry, rev}}}: each change gets the next number, so a device asks "since n". */
let store = null;
let saving = Promise.resolve();

async function load() {
  if (store) return store;
  try {
    store = JSON.parse(await readFile(FILE, "utf8"));
    if (!store || typeof store.rev !== "number" || typeof store.entries !== "object") throw new Error("bad file");
  } catch {
    store = { rev: 0, entries: {} };
  }
  return store;
}

function persist() {
  saving = saving.then(async () => {
    await mkdir(DATA, { recursive: true });
    await writeFile(`${FILE}.new`, JSON.stringify(store));
    await rename(`${FILE}.new`, FILE);
  }).catch((e) => console.error("history not saved:", e));
}

const okEntry = (w) =>
  w && typeof w === "object" && typeof w.key === "string" && /^(f|e)-[\w.-]{1,40}$/.test(w.key) && typeof w.at === "number" && Number.isFinite(w.at);

async function sync(req, res) {
  let body;
  try {
    body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
  } catch {
    return send(res, 400, { error: "Not JSON." });
  }
  const s = await load();
  const since = Number(body.since) || 0;
  let changed = false;
  // what this device changed: kept when newer than what the server has
  for (const w of Array.isArray(body.entries) ? body.entries : []) {
    if (!okEntry(w)) continue;
    const have = s.entries[w.key];
    if (have && have.at >= w.at) continue;
    s.entries[w.key] = { ...w, rev: ++s.rev };
    changed = true;
  }
  if (changed) {
    // tidy: forgotten entries go after a while, and the oldest go past the limit
    const cut = Date.now() - GONE_DAYS * 24 * 3600_000;
    const list = Object.values(s.entries).filter((w) => !(w.gone && w.at < cut)).sort((x, y) => y.at - x.at).slice(0, MAX_ENTRIES);
    s.entries = Object.fromEntries(list.map((w) => [w.key, w]));
    persist();
  }
  // a newer server file than the device knows (e.g. restored): everything again
  const from = since > s.rev ? 0 : since;
  const out = Object.values(s.entries).filter((w) => w.rev > from).map(({ rev, ...w }) => w);
  send(res, 200, { rev: s.rev, entries: out });
}

let index = null;
async function page(res, path) {
  const file = normalize(join(WWW, path));
  if (file.startsWith(WWW) && extname(file)) {
    try {
      if ((await stat(file)).isFile()) {
        res.writeHead(200, {
          "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
          // the built files carry their version in the name: keep them; the rest: ask again
          "cache-control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
        });
        return res.end(await readFile(file));
      }
    } catch {
      /* not there */
    }
    return send(res, 404, "Not found", "text/plain");
  }
  // every page of the app is the same index.html (it finds its own way)
  index ??= (await readFile(join(WWW, "index.html"), "utf8")).replace("<head>", `<head>${HOME_SCREEN}`);
  res.writeHead(200, { "content-type": TYPES[".html"], "cache-control": "no-cache" });
  res.end(index);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS);
      return res.end();
    }
    if (url.pathname === "/sync") return req.method === "POST" ? await sync(req, res) : send(res, 405, { error: "POST only." });
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "No." });
    return await page(res, decodeURIComponent(url.pathname));
  } catch (e) {
    if (!res.headersSent) send(res, 500, { error: String(e) });
    else res.end();
  }
}).listen(PORT, () => console.log(`KaraTV web on port ${PORT}, screens from ${WWW}, history in ${DATA}`));
