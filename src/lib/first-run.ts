/**
 * KaraTV presets no country and no language: people choose their groups and subtitles. Devices set
 * up before 1.10 never had to choose, so on those what they were already showing stays as it was.
 */
const KEY = "sofatv-started";
let old: boolean | null = null;

/** True on a device that already had a playlist before groups and subtitles had to be chosen. */
export function setUpBefore(): boolean {
  if (typeof window === "undefined") return false;
  if (old === null) {
    try {
      const mark = localStorage.getItem(KEY);
      old = mark ? mark === "old" : !!(JSON.parse(localStorage.getItem("sofatv-settings") ?? "{}") as { playlist?: string }).playlist;
      if (!mark) localStorage.setItem(KEY, old ? "old" : "new");
    } catch {
      old = false;
    }
  }
  return old;
}

/** Another playlist was added: from here on the groups are chosen. */
export function startFresh(): void {
  old = false;
  localStorage.setItem(KEY, "new");
}
