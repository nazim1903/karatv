# KaraTV for Windows

The same KaraTV screens as the Fire Stick app, in a Windows app (Electron). Films and episodes
play in **mpv** (MKV, HEVC / 4K, Dolby / DTS sound, subtitles inside the file); live TV plays in
the window. Playlist, debrid token, add-ons and history stay in this PC's app storage
(`%APPDATA%\KaraTV`), never in the repo.

## First time on a PC
```
cd desktop
npm install
npm run mpv          # downloads mpv (Windows build by shinchiro, linked from mpv.io)
```

## After a change: build and install on this PC
```
node update-pc.mjs
```
Builds the screens (`vite.android.config.ts`, same as the Fire Stick), packs
`release\KaraTV-Setup-<version>.exe`, copies it to the desktop as `KaraTV-Setup.exe` and installs
it over the old one (everything you set up is kept).

`npm start` runs it without installing (set `KARATV_PROFILE=<folder>` for a separate test profile).

## Keys
- KaraTV: arrows, Enter = OK, Esc (or the mouse's back button) = Back, F11 switches full screen on / off (it opens full screen; your choice is kept).
- Films (mpv): Esc / Backspace leave (the place is kept) · Space / Enter pause · ◀ ▶ −10 s / +30 s ·
  ▲ ▼ ±60 s · mouse wheel or + − volume · m mute · c / s subtitles · a audio track · f full screen ·
  n next episode.

## Files
- `main.cjs` — window, the app's files (`karatv://app`), the bridge (Real-Debrid requests, TV guide
  downloads, mpv) — the same bridge the Fire Stick app gives (`KaraTVNative`).
- `preload.cjs` — the bridge as the page sees it.
- `mpv-config/` — KaraTV's own mpv settings and keys (an mpv set up elsewhere on the PC is not used).
