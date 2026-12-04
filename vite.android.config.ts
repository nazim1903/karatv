// Fire Stick / Android build: the same app as plain files (no web server), packed into the
// Android app in android/. Build with `npm run build:android`. The web/Lovable build uses
// vite.config.ts and is not affected by this file.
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
    build: { outDir: "dist-android", target: ["chrome69"], cssTarget: ["chrome69"] },
  },
});
