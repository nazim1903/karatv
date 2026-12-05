// Builds a new KaraTV for Windows and installs it over the old one on this PC (your playlist,
// token, add-ons and history are kept). Also copies the setup to the desktop.
// Usage: node update-pc.mjs   (after `npm install` and `npm run mpv` once)
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const here = import.meta.dirname;
const node = process.execPath;
execFileSync(node, [join(here, "build-web.mjs")], { stdio: "inherit" });
execFileSync(join(here, "node_modules/.bin/electron-builder.cmd"), ["--win", "nsis", "--publish", "never"], { cwd: here, stdio: "inherit", shell: true });
const { version } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const setup = join(here, "release", `KaraTV-Setup-${version}.exe`);
for (const desk of [join(homedir(), "OneDrive", "Desktop"), join(homedir(), "Desktop")]) {
  try {
    copyFileSync(setup, join(desk, "KaraTV-Setup.exe"));
    console.log("setup copied to", desk);
    break;
  } catch {
    /* no such desktop */
  }
}
try {
  execFileSync("taskkill", ["/im", "KaraTV.exe", "/f"], { stdio: "ignore" });
} catch {
  /* not running */
}
execFileSync(setup, ["/S"], { stdio: "inherit" });
console.log("KaraTV", version, "installed");
