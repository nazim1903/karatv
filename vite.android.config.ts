// Fire Stick / Android build: the same app as plain files (no web server), packed into the
// Android app in android/. Build with `npm run build:android`. The web/Lovable build uses
// vite.config.ts and is not affected by this file.
// `npm run build:web` builds the same files into dist-web for the iPhone copy on the home server
// (web/server.mjs), which also keeps the shared watch history (VITE_HOME_SERVER, src/lib/history.ts).
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  nitro: false,
  tanstackStart: {
    server: { entry: "server" },
    spa: { enabled: true, prerender: { outputPath: "/index.html", crawlLinks: false } },
  },
  vite: {
    base: "/",
    // older TV web engines (Fire Stick WebViews can be Chrome 90 or older)
    build: { outDir: process.env.KARATV_WEB ? "dist-web" : "dist-android", target: ["chrome69"], cssTarget: ["chrome69"] },
  },
});
