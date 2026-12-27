# Installing KaraTV

The installers are on the **Releases** page of this repo (right-hand side on GitHub →
"Releases", or `github.com/nazim1903/karatv/releases`). Download the newest one.

Nothing private is inside the installers: the playlist link, Real-Debrid token and add-ons are
typed in once on each device and stay only on that device.

## Windows PC

1. Download **`KaraTV-Setup-<version>.exe`** from the newest release.
2. Double-click it.
3. Windows may show a blue **"Windows protected your PC"** box (the app isn't signed with a paid
   certificate). Click **More info** → **Run anyway**.
4. Choose where to install (the suggested place is fine) → **Install** → **Finish**.
   KaraTV opens full screen; there is now a KaraTV icon on the desktop and in the Start menu.
5. First time only, in **Settings**:
   - paste the **playlist (M3U) link**,
   - paste the **Real-Debrid token**,
   - add the **add-ons** (AIOStreams link, and the adult ones if wanted, then switch
     "Show adult content" on).

**Keys:** arrows to move, Enter = OK, Esc (or the mouse's back button) = Back, F11 = full screen
on/off. In a film: Space pause, ◀ ▶ −10 s / +30 s, ▲ ▼ ±60 s, mouse wheel = volume, c subtitles,
a audio track, n next episode, Esc leaves (the place is remembered).

**Updating:** from version 1.9: **Settings → Update** in KaraTV. Older versions: download the newer setup and run it over the old one. Settings, playlist, favourites
and history are kept. (Uninstalling from Windows Settings → Apps also keeps them.)

## Fire Stick / Fire TV

1. On the Fire Stick: **Settings → My Fire TV → Developer options** → turn on **ADB debugging**
   and **Apps from Unknown Sources** (if Developer options is missing: Settings → My Fire TV →
   About → click the device name 7 times).
2. Install the **Downloader** app from the Amazon store, or use ADB from a PC.
3. Get **`KaraTV.apk`** from the newest release onto the stick:
   - with a PC on the same Wi-Fi: `adb connect <fire-stick-ip>:5555` then `adb install -r KaraTV.apk`
     (accept the "Allow USB debugging" box on the TV the first time), or
   - with Downloader: the release is private, so first upload the APK somewhere you can reach
     with a short link, then type that link into Downloader.
4. Open **KaraTV** from Apps (hold Home → Apps, or move it to the front row).
5. First time only: enter the playlist link, Real-Debrid token and add-ons in **Settings**, as on
   the PC.

**Updating:** from version 1.9: **Settings → Update** in KaraTV (the first time, allow KaraTV to
install apps, then open it again). Older versions: install the newer APK the same way
(`adb install -r`). Everything set up is kept.
Don't uninstall first — that erases the playlist, token, favourites and add-ons.

## For the developer
- Windows app source and build: [`desktop/README.md`](desktop/README.md)
- Fire Stick app source and build: `android/`
