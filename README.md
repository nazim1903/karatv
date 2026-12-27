# KaraTV

**To install the app on a PC or Fire Stick, see [INSTALL.md](INSTALL.md)** — the installers are under [Releases](https://github.com/nazim1903/karatv/releases).

KaraTV is an IPTV player for the TV: Fire Stick, Android TV boxes, Android phones and Windows.

- Live TV with channel groups, favourites and a TV guide
- Films and series, with subtitles, "continue watching" and a next-episode countdown
- Made for the remote: large text, and everything works with the arrow keys, OK and Back
- Add your playlist by scanning a code on the TV with your phone
- New versions with the Update button in Settings

You need your own playlist link (M3U / Xtream) from your TV provider. KaraTV has no channels of its own.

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
- `vite.android.config.ts` builds the screens as plain files. The web build
  (`vite.config.ts`) isn't affected.
- `scripts/android-css.mjs` rewrites the styles for older TV web engines.
- `src/lib/native.ts` is where a film is handed to the device's player.
- The debug build (`assembleDebug`) is a separate "KaraTV test" app that can be driven from
  the PC for testing.
