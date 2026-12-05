// Builds the KaraTV screens (the same files as the Fire Stick app) into desktop/www.
import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const node = process.execPath;
execFileSync(node, [join(root, "node_modules/vite/bin/vite.js"), "build", "-c", "vite.android.config.ts"], { cwd: root, stdio: "inherit" });
execFileSync(node, [join(root, "scripts/android-css.mjs")], { cwd: root, stdio: "inherit" });
const www = join(import.meta.dirname, "www");
rmSync(www, { recursive: true, force: true });
cpSync(join(root, "dist-android/client"), www, { recursive: true });
console.log("screens copied to", www);
