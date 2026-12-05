# KaraTV

**To install the app on a PC or Fire Stick, see [INSTALL.md](INSTALL.md)** — the installers are under [Releases](https://github.com/nazim1903/karatv/releases).

- A TV-style app at 1920×1080, dark theme, large text, readable from the sofa.
- Everything usable with arrow keys, OK and Back:
  - no hover-only buttons, no tiny icons, no swipe gestures
  - a very clear highlight on the selected item (glow, border or scale)
- Fake sample data for now: channel names, logos, categories, a "now/next" programme. Tell it not to add a login, a database or Supabase, which only gets in the way here.
- Screens to design:
  a. Home: continue watching, favourites, categories.
  b. Channel list: groups on the left (News, Sport, Kids…), channels with logo and the current programme.
  c. Player: full screen, with an info bar that appears on a key press: channel, programme, time, next.
  d. TV guide (EPG) grid, if your list has a guide.
  e. Search with an on-screen keyboard, which the Fire Stick needs.
  f. Settings: playlist URL, and an EPG URL.
- If you want films and series: a poster grid and a detail page.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/37096750-59cc-4de2-bfe3-1e76871d2e1c).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Fire Stick app

The `android/` folder is the Fire Stick / Android TV app. It holds the same KaraTV screens,
and films and episodes play in the device's own video player. That player handles MKV, HEVC
and 4K, the subtitles and audio languages inside the file, and the online subtitles.
Your login, tokens and history stay on the device.

Build (Windows, PowerShell, from the project folder):

```powershell
npm run build:android                      # the screens, made to suit older TV web engines
$env:JAVA_HOME = "$env:USERPROFILE\Tools\jdk-21.0.13.1+2"
cd android; .\gradlew.bat assembleRelease  # -> android\app\build\outputs\apk\release\app-release.apk
```

Install on the Fire Stick (once: Settings → My Fire TV → About → press OK on the name 7 times;
then Developer options → ADB debugging ON; the IP is under About → Network):

```powershell
.\install-on-firestick.ps1 192.168.x.x
```

The signing key is outside the repo (`%USERPROFILE%\Tools\karatv-signing`). Keep a backup:
updates only install over the app when they're signed with the same key.

Notes:
- `vite.android.config.ts` builds the screens as plain files. The web/Lovable build
  (`vite.config.ts`) isn't affected.
- `scripts/android-css.mjs` rewrites the styles for older TV web engines.
- `src/lib/native.ts` is where a film is handed to the device's player.
- The debug build (`assembleDebug`) is a separate "KaraTV test" app that can be driven from
  the PC for testing.
