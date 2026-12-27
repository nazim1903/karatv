# Installing KaraTV

The installers are on the **Releases** page of this repo (right-hand side on GitHub →
"Releases", or `github.com/nazim1903/karatv/releases`). Download the newest one.

KaraTV has no channels of its own: you need a playlist link from your TV provider. You add it once
on each device, and it stays on that device.

## Windows PC

1. Download **`KaraTV-Setup-<version>.exe`** from the newest release.
2. Double-click it.
3. Windows may show a blue **"Windows protected your PC"** box (the app isn't signed with a paid
   certificate). Click **More info** → **Run anyway**.
4. Choose where to install (the suggested place is fine) → **Install** → **Finish**.
   KaraTV opens full screen; there is now a KaraTV icon on the desktop and in the Start menu.
5. First time only: paste your **playlist link** in **Settings** and press **Check and save**.

**Keys:** arrows to move, Enter = OK, Esc (or the mouse's back button) = Back, F11 = full screen
on/off. In a film: Space pause, ◀ ▶ −10 s / +30 s, ▲ ▼ ±60 s, mouse wheel = volume, c subtitles,
a audio track, n next episode, Esc leaves (the place is remembered).

**Updating:** from version 1.9: **Settings → Update** in KaraTV. Older versions: download the newer setup and run it over the old one. Settings, playlist, favourites
and history are kept. (Uninstalling from Windows Settings → Apps also keeps them.)

## Fire Stick / Fire TV

1. On the Fire Stick, install **Downloader** from the Amazon app store.
2. Allow it to install apps: **Settings → My Fire TV → Developer options → Install unknown apps** →
   turn on **Downloader**. (If Developer options is missing: Settings → My Fire TV → About → press OK
   on the device name 7 times.)
3. In Downloader, type **`tinyurl.com/karatv-tv`**, then choose **Install**.
4. Open **KaraTV** from Apps (hold Home → Apps, or move it to the front row).
5. First time only: go to **Settings → Playlist**, scan the code on the TV with your phone (on the
   same Wi-Fi), paste your playlist link and press **Send to TV**. You can also type it with the remote.

With a PC on the same Wi-Fi you can use ADB instead: turn on **ADB debugging** in Developer options, then
`adb connect <fire-stick-ip>:5555` and `adb install -r KaraTV.apk`.

Other Android TV boxes work the same way. On an Android phone, open the link in the browser, install
the file and paste your playlist link in Settings.

**Updating:** from version 1.9: **Settings → Update** in KaraTV (the first time, allow KaraTV to
install apps, then open it again). Older versions: install the newer APK the same way
(`adb install -r`). Everything set up is kept.
Don't uninstall first — that erases the playlist, favourites and history.

## For the developer
- Windows app source and build: [`desktop/README.md`](desktop/README.md)
- Fire Stick app source and build: `android/`
