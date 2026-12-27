# KaraTV

A free IPTV player made for the sofa: large text, clear colours, and everything works with the remote.
For **Fire Stick, Android TV boxes, Android phones and Windows**.

![KaraTV home screen](docs/screenshots/home.png)

> **KaraTV is only a player. It has no channels, films or playlists of its own.** You need your own
> playlist link from a TV provider you are allowed to use. Please don't ask for playlists here.

## Download

| Device | Download |
|---|---|
| Fire Stick, Android TV, Android phone | [**KaraTV.apk**](https://github.com/nazim1903/karatv/releases/latest/download/KaraTV.apk) (short link for the TV: `tinyurl.com/karatv-tv`) |
| Windows PC | **KaraTV-Setup** on the [releases page](https://github.com/nazim1903/karatv/releases/latest) |

Step by step: [INSTALL.md](INSTALL.md). New versions come with the **Update** button in Settings.

## What it does

- **Live TV** with channel groups, favourites and recently watched channels
- **Films and series** with subtitles, and "continue watching"
- **Next episode** starts by itself after a countdown, and finished episodes are ticked
- **TV guide** (Turkish channels only for now)
- **No typing with the remote:** scan a code on the TV and paste your playlist link on your phone
- **Your login stays on your device.** There is no KaraTV account

| Channels | TV guide |
|---|---|
| ![Channel list](docs/screenshots/channels.png) | ![TV guide](docs/screenshots/guide.png) |
| **Films** | **Series** |
| ![Films](docs/screenshots/films.png) | ![A series page with ticked episodes](docs/screenshots/series.png) |
| **Scan to add your playlist** | **…and paste it on your phone** |
| ![Settings with the QR code](docs/screenshots/settings.png) | <img src="docs/screenshots/phone.png" alt="The page on the phone" width="260"> |

The channels, films and pictures in these screenshots are invented.

## Good to know

- The playlist link must contain `username=` and `password=` (an "Xtream" link, the most common kind).
  Plain `.m3u` files don't work yet.
- **No channels showing?** At first only the Turkish groups are on. Pick yours in **Settings → Choose groups**.
- Subtitles start in Romanian. Change the language in **Settings → Subtitles**.
- Windows shows a warning when you install, because the app isn't signed with a paid certificate.

## Tell us what you think

KaraTV is young, and opinions help a lot: [**give feedback or report a problem**](https://github.com/nazim1903/karatv/issues/new/choose).
What device do you use, and what annoyed you first? Never post your playlist link: that page is public.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone https://github.com/nazim1903/karatv.git
cd karatv
npm i
npm run dev
```

## Fire Stick app

The `android/` folder is the Fire Stick / Android TV app. It holds the same KaraTV screens,
and films and episodes play in the device's own video player. That player handles MKV, HEVC
and 4K, the subtitles and audio languages inside the file, and the online subtitles.
Your login and history stay on the device.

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
