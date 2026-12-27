// KaraTV for Windows: the same screens as the Fire Stick app, in their own window. Films and
// episodes play in mpv (MKV, HEVC / 4K, Dolby / DTS sound, subtitles inside the file); live TV
// plays in the window. Your playlist, debrid token and history stay in this PC's app storage.
"use strict";
const { app, BrowserWindow, Menu, ipcMain, protocol, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const net = require("node:net");

// a separate profile for testing (never the real one): KARATV_PROFILE=<folder>
if (process.env.KARATV_PROFILE) app.setPath("userData", process.env.KARATV_PROFILE);

const SCHEME = "karatv";
const ORIGIN = `${SCHEME}://app`;
const RES = app.isPackaged ? process.resourcesPath : __dirname;
const WWW = path.join(RES, "www");
const MPV = path.join(RES, "mpv", "mpv.exe");
const MPV_CONF = path.join(RES, "mpv-config");
const DATA = app.getPath("userData");
const GUIDE_DIR = path.join(DATA, "guide");
const PENDING = path.join(DATA, "player-pending.json");
const SETTINGS = path.join(DATA, "window.json");

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) app.quit();

/** @type {BrowserWindow | null} */
let win = null;

// --- small saved settings (window state, mpv volume) -------------------------------------
function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}
// full screen like a TV unless you switched it off (F11)
const settings = { fullscreen: true, volume: 100, ...readJson(SETTINGS, {}) };
const saveSettings = () => fs.promises.writeFile(SETTINGS, JSON.stringify(settings)).catch(() => {});

// --- the app's files -----------------------------------------------------------------------
const MIME = {
  html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json",
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", ico: "image/x-icon",
  woff2: "font/woff2", woff: "font/woff", txt: "text/plain", xml: "application/xml; charset=utf-8",
};
const mime = (f) => MIME[path.extname(f).slice(1).toLowerCase()] ?? "application/octet-stream";

async function serve(request) {
  const url = new URL(request.url);
  const clean = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  // TV guide files downloaded by guide() below
  if (clean.startsWith("__guide/")) {
    const f = path.join(GUIDE_DIR, path.basename(clean));
    try {
      return new Response(await fs.promises.readFile(f), { headers: { "content-type": mime(f) } });
    } catch {
      return new Response("", { status: 404 });
    }
  }
  // any address that isn't a file gets the app page (it shows the right screen)
  const last = clean.split("/").pop() ?? "";
  let file = clean === "" || !last.includes(".") ? "index.html" : clean;
  let full = path.resolve(WWW, file);
  if (!full.startsWith(path.resolve(WWW) + path.sep)) return new Response("", { status: 403 });
  try {
    return new Response(await fs.promises.readFile(full), { headers: { "content-type": mime(full) } });
  } catch {
    if (file === "index.html") return new Response("", { status: 404 });
    full = path.join(WWW, "index.html");
    return new Response(await fs.promises.readFile(full), { headers: { "content-type": mime(full) } });
  }
}

// --- calling into the page -----------------------------------------------------------------
function call(fn, ...args) {
  if (!win || win.isDestroyed()) return Promise.resolve(false);
  const js = `window.${fn} ? window.${fn}(${args.map((a) => JSON.stringify(a)).join(",")}) : false`;
  return win.webContents.executeJavaScript(js, true).catch(() => false);
}

/** Only the app's own page may use the bridge. */
const fromApp = (e) => !!e.senderFrame && e.senderFrame.url.startsWith(ORIGIN + "/");

// --- playlists and TV guide files (downloaded, unpacked, served at /__guide/) ---------------
ipcMain.on("karatv:download", async (e, id, url, maxAgeMin) => {
  if (!fromApp(e)) return;
  const name = crypto.createHash("sha1").update(url).digest("hex") + ".xml";
  const file = path.join(GUIDE_DIR, name);
  const part = `${file}.${id}.part`;
  let result;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("not a web address");
    const fresh = fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < maxAgeMin * 60_000;
    if (!fresh) {
      const res = await fetch(u, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      let buf = Buffer.from(await res.arrayBuffer());
      if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
      await fs.promises.mkdir(GUIDE_DIR, { recursive: true });
      // files not used for a week
      for (const f of await fs.promises.readdir(GUIDE_DIR)) {
        const old = path.join(GUIDE_DIR, f);
        if (Date.now() - fs.statSync(old).mtimeMs > 7 * 24 * 3600_000) await fs.promises.rm(old, { force: true });
      }
      await fs.promises.writeFile(part, buf);
      await fs.promises.rename(part, file);
    }
    result = { path: `/__guide/${name}` };
  } catch (err) {
    // offline or the site is down: the last copy is better than nothing (not when checking a link)
    result = maxAgeMin > 0 && fs.existsSync(file) ? { path: `/__guide/${name}` } : { error: String(err?.message ?? "download failed") };
  }
  call("__karatvGuide", id, result);
});

// A web page may only read a stream when its server says so, and most TV servers don't (they expect
// a TV player). While a channel is on, the app adds that permission.
let streams = false;
ipcMain.on("karatv:streams", (e, on) => {
  if (fromApp(e)) streams = on === true;
});
function allowStreams(session) {
  session.webRequest.onHeadersReceived((d, cb) => {
    if (!streams || d.resourceType !== "xhr" || !/^https?:/.test(d.url)) return cb({});
    const h = Object.fromEntries(Object.entries(d.responseHeaders ?? {}).filter(([k]) => k.toLowerCase() !== "access-control-allow-origin"));
    cb({ responseHeaders: { ...h, "Access-Control-Allow-Origin": ["*"] } });
  });
}

ipcMain.on("karatv:exit", (e) => {
  if (fromApp(e)) app.quit();
});
ipcMain.on("karatv:version", (e) => {
  e.returnValue = app.getVersion();
});

// --- the Update button in Settings: the newest setup from the GitHub releases page -----------
let updating = false;
ipcMain.on("karatv:update", async (e) => {
  if (!fromApp(e) || updating) return;
  updating = true;
  const tell = (m) => call("__karatvUpdate", m);
  try {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.autoDownload = false;
    autoUpdater.removeAllListeners("download-progress");
    autoUpdater.on("download-progress", (p) => tell({ state: "downloading", pct: Math.floor(p.percent) }));
    const found = await autoUpdater.checkForUpdates();
    if (!found?.isUpdateAvailable) throw new Error("no newer version");
    await autoUpdater.downloadUpdate();
    await tell({ state: "installing" });
    // closes KaraTV, installs without questions and opens it again
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 800);
  } catch (err) {
    updating = false;
    tell({ state: "error", message: String(err?.message ?? err) });
  }
});

// --- films and episodes: mpv ---------------------------------------------------------------
/** ISO codes as they appear in files (subtitle settings use 3-letter codes). */
const LANG_ALIASES = [
  ["ron", "rum", "ro"], ["tur", "tr"], ["eng", "en"], ["deu", "ger", "de"], ["fra", "fre", "fr"], ["spa", "es"], ["ita", "it"],
  ["nld", "dut", "nl"], ["por", "pt"], ["pob", "pt-br"], ["ara", "ar"], ["rus", "ru"], ["ces", "cze", "cs"], ["ell", "gre", "el"],
  ["sqi", "alb", "sq"], ["fas", "per", "fa"], ["zho", "chi", "zh"], ["slk", "slo", "sk"], ["slv", "sl"], ["srp", "scc", "sr"],
  ["hrv", "hr"], ["bos", "bs"], ["bul", "bg"], ["pol", "pl"], ["swe", "sv"], ["nor", "nob", "no"], ["dan", "da"], ["fin", "fi"],
  ["hun", "hu"], ["heb", "he"], ["ukr", "uk"], ["aze", "az"], ["kur", "ku"], ["jpn", "ja"], ["kor", "ko"], ["vie", "vi"],
  ["tha", "th"], ["ind", "id"], ["hin", "hi"],
];
const aliases = (lang) => LANG_ALIASES.find((l) => l.includes(lang)) ?? [lang];

let player = null; // { proc, sock, req, pos, dur, action, saver }

function result(p, action) {
  return { key: p.req.key, pos: p.pos, dur: p.dur, action, meta: p.req.meta ?? null };
}

function savePending(p) {
  if (p.dur > 0) fs.promises.writeFile(PENDING, JSON.stringify(result(p, "progress"))).catch(() => {});
}

function play(json) {
  const req = JSON.parse(json);
  if (typeof req.url !== "string" || !/^https?:\/\//i.test(req.url)) return;
  if (player) {
    player.action = "back";
    player.proc.kill();
  }
  const pipe = `\\\\.\\pipe\\karatv-mpv-${process.pid}-${Date.now()}`;
  const title = String(req.title ?? "KaraTV");
  const lang = typeof req.lang === "string" && req.lang ? req.lang : null;
  const scale = req.size === "s" ? 0.8 : req.size === "l" ? 1.25 : 1.0;
  const args = [
    `--config-dir=${MPV_CONF}`,
    `--input-ipc-server=${pipe}`,
    `--force-media-title=${title}`,
    `--title=KaraTV · ${title}`,
    `--volume=${Math.max(0, Math.min(130, Number(settings.volume) || 100))}`,
    `--sub-scale=${scale}`,
    ...(lang ? [`--slang=${aliases(lang).join(",")}`] : ["--sid=no"]),
    ...(req.start > 0 ? [`--start=${Math.floor(req.start)}`] : []),
    "--",
    req.url,
  ];
  const proc = spawn(MPV, args, { stdio: "ignore", windowsHide: false });
  const p = { proc, sock: null, req, pos: Number(req.start) || 0, dur: 0, action: "back", saver: null };
  player = p;

  proc.on("error", () => finish(p, "back"));
  proc.on("exit", () => finish(p, p.action));
  p.saver = setInterval(() => {
    savePending(p);
    if (p.dur > 0) call("__karatvPlayerDone", result(p, "progress"));
  }, 10_000);
  connect(p, pipe, 0);
}

function connect(p, pipe, tries) {
  if (player !== p) return;
  const sock = net.connect(pipe);
  sock.on("error", () => {
    if (tries < 50) setTimeout(() => connect(p, pipe, tries + 1), 200);
  });
  sock.on("connect", () => {
    p.sock = sock;
    const send = (command, request_id) => sock.write(JSON.stringify({ command, ...(request_id ? { request_id } : {}) }) + "\n");
    p.send = send;
    send(["observe_property", 1, "time-pos"]);
    send(["observe_property", 2, "duration"]);
    send(["observe_property", 3, "volume"]);
    let buf = "";
    sock.on("data", (d) => {
      buf += d.toString("utf8");
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        try {
          onMpv(p, JSON.parse(line));
        } catch {
          /* not JSON */
        }
      }
    });
  });
}

// --- the next-episode countdown (series): the last 30 s, counting down 10 s -------------------
const CARD_AT = 30;
const COUNTDOWN = 10;

/** While the countdown shows, Enter plays the next episode now and Esc / Backspace keep watching. */
function cardKeys(p, on) {
  if (p.cardKeys === on) return;
  p.cardKeys = on;
  p.send(["keybind", "ENTER", on ? "script-message karatv-next" : "cycle pause"]);
  p.send(["keybind", "ESC", on ? "script-message karatv-stay" : "quit"]);
  p.send(["keybind", "BS", on ? "script-message karatv-stay" : "quit"]);
}

function nextCard(p) {
  if (!p.send) return;
  const left = p.dur > 0 ? p.dur - p.pos : Infinity;
  const on = !!p.req.next && !p.stay && p.dur > 300 && left <= CARD_AT;
  cardKeys(p, on);
  if (!on) {
    if (p.cardShown) p.send(["show-text", "", 1]);
    p.cardShown = false;
    return;
  }
  p.cardShown = true;
  const count = Math.max(0, Math.ceil(left - (CARD_AT - COUNTDOWN)));
  if (count === p.lastCount) return;
  p.lastCount = count;
  const name = typeof p.req.nextTitle === "string" && p.req.nextTitle ? p.req.nextTitle : "the next episode";
  p.send(["show-text", `Next episode: ${name}\n▶ Playing in ${count}   ·   Enter: play now   ·   Esc: keep watching`, 2000]);
  if (count === 0) {
    p.action = "next";
    p.send(["quit"]);
  }
}

function onMpv(p, m) {
  if (m.event === "property-change") {
    if (m.name === "time-pos" && typeof m.data === "number") {
      p.pos = m.data;
      nextCard(p);
    }
    else if (m.name === "duration" && typeof m.data === "number") p.dur = m.data;
    else if (m.name === "volume" && typeof m.data === "number") settings.volume = Math.round(m.data);
  } else if (m.event === "file-loaded") {
    // is a subtitle in the file already on (the language chosen in Settings)?
    p.send(["get_property", "sid"], 7);
  } else if (m.request_id === 7) {
    addSubs(p, m.data === false || m.data === "no" || m.data == null);
  } else if (m.event === "client-message" && m.args?.[0] === "karatv-next") {
    if (p.req.next) {
      p.action = "next";
      p.send(["quit"]);
    }
  } else if (m.event === "client-message" && m.args?.[0] === "karatv-stay") {
    // keep watching the credits: no countdown, and at the end back to the series
    p.stay = true;
    nextCard(p);
  } else if (m.event === "end-file" && m.reason === "eof") {
    p.action = p.req.next && !p.stay ? "next" : "ended";
  }
}

/** The online subtitles (from KaraTV's subtitle search), as extra tracks; the preferred one on. */
function addSubs(p, noneOn) {
  const subs = Array.isArray(p.req.subs) ? p.req.subs : [];
  const want = typeof p.req.lang === "string" && p.req.lang ? aliases(p.req.lang) : null;
  let picked = !noneOn || !want;
  for (const s of subs) {
    if (typeof s?.url !== "string" || !/^https?:\/\//i.test(s.url)) continue;
    const select = !picked && want.includes(s.lang);
    if (select) picked = true;
    p.send(["sub-add", s.url, select ? "select" : "auto", `${s.label ?? s.lang} (online)`, s.lang ?? ""]);
  }
}

function finish(p, action) {
  if (p.done) return;
  p.done = true;
  clearInterval(p.saver);
  p.sock?.destroy();
  saveSettings();
  const r = result(p, action);
  fs.promises.rm(PENDING, { force: true }).catch(() => {});
  if (player === p) player = null;
  if (win && !win.isDestroyed()) {
    win.show();
    win.focus();
    win.webContents.focus();
  }
  call("__karatvPlayerDone", r);
}

ipcMain.on("karatv:play", (e, json) => {
  if (!fromApp(e)) return;
  try {
    play(json);
  } catch {
    /* a broken request: nothing to play */
  }
});

/** A film that was on when KaraTV was closed: its place goes into "continue watching". */
async function deliverPending() {
  const pending = readJson(PENDING, null);
  if (!pending) return;
  if ((await call("__karatvPlayerDone", { ...pending, action: "restore" })) === true) fs.promises.rm(PENDING, { force: true }).catch(() => {});
}

// --- the window ----------------------------------------------------------------------------
function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 960,
    minHeight: 540,
    show: false,
    backgroundColor: "#0d1220",
    title: "KaraTV",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    fullscreen: !!settings.fullscreen,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      // the IPTV provider is often plain http
      allowRunningInsecureContent: true,
      autoplayPolicy: "no-user-gesture-required",
      spellcheck: false,
    },
  });
  if (!settings.fullscreen) win.maximize();
  win.once("ready-to-show", () => win.show());

  // links to other sites open in the browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (url.startsWith(ORIGIN + "/")) return;
    e.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });
  allowStreams(win.webContents.session);
  win.webContents.session.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === "fullscreen"));

  // F11 full screen (remembered); the mouse's back button is Back
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  win.on("enter-full-screen", () => {
    settings.fullscreen = true;
    saveSettings();
  });
  win.on("leave-full-screen", () => {
    settings.fullscreen = false;
    saveSettings();
  });
  win.on("app-command", (_e, cmd) => {
    if (cmd === "browser-backward") win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
  });

  win.webContents.on("did-finish-load", () => setTimeout(deliverPending, 500));
  win.on("closed", () => {
    win = null;
    if (player) player.proc.kill();
  });
  win.loadURL(ORIGIN + "/");
}

app.on("second-instance", () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  protocol.handle(SCHEME, serve);
  createWindow();
});

app.on("window-all-closed", () => app.quit());
