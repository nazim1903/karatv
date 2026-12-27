// Builds the KaraTV screens for the iPhone copy (web/server.mjs) into dist-web/client: the same
// files as the Fire Stick app; it shares the watch history with the server it is served from.
// Usage: npm run build:web   then   node web/deploy.mjs
import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const node = process.execPath;
const env = { ...process.env, KARATV_WEB: "1", VITE_HOME_SERVER: "1" };
execFileSync(node, [join(root, "node_modules/vite/bin/vite.js"), "build", "-c", "vite.android.config.ts"], { cwd: root, stdio: "inherit", env });
execFileSync(node, [join(root, "scripts/android-css.mjs"), "dist-web/client/assets"], { cwd: root, stdio: "inherit" });
copyFileSync(join(root, "android/app/src/main/res/drawable-xxxhdpi/app_icon.png"), join(root, "dist-web/client/apple-touch-icon.png"));
console.log("built into dist-web/client");
