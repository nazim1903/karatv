// Downloads the Windows build of mpv (the film player) into desktop/mpv. Run once before
// building the setup: `npm run mpv`. Builds by shinchiro, the ones mpv.io links to for Windows.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const here = import.meta.dirname;
const out = join(here, "mpv");
const tmp = join(here, ".download");
const SEVEN = ["C:/Program Files/7-Zip/7z.exe", "C:/Program Files (x86)/7-Zip/7z.exe"].find(existsSync);
if (!SEVEN) throw new Error("7-Zip is needed to unpack mpv");

const rel = await (await fetch("https://api.github.com/repos/shinchiro/mpv-winbuild-cmake/releases/latest", { headers: { "User-Agent": "karatv-build" } })).json();
// the plain x86_64 build (runs on every 64-bit PC; "v3" needs newer CPUs)
const asset = rel.assets?.find((a) => /^mpv-x86_64-\d{8}-git-[0-9a-f]+\.7z$/.test(a.name));
if (!asset) throw new Error("no mpv build found in " + rel.tag_name);
console.log("mpv build:", asset.name, Math.round(asset.size / 1e6), "MB");

rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const file = join(tmp, asset.name);
const res = await fetch(asset.browser_download_url, { headers: { "User-Agent": "karatv-build" } });
if (!res.ok) throw new Error("download failed: " + res.status);
writeFileSync(file, Buffer.from(await res.arrayBuffer()));

rmSync(out, { recursive: true, force: true });
execFileSync(SEVEN, ["x", file, `-o${out}`, "-y"], { stdio: "ignore" });
rmSync(tmp, { recursive: true, force: true });
writeFileSync(join(out, "KARATV-SOURCE.txt"), `${asset.name}\n${asset.browser_download_url}\n`);
console.log("unpacked:", readdirSync(out).join(", "));
