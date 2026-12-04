/** Full screen for the players: on when a player opens, off when it closes, F / button toggles. */
export function enterFullscreen() {
  if (typeof document === "undefined" || document.fullscreenElement || !document.fullscreenEnabled) return;
  void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
}

export function exitFullscreen() {
  if (typeof document !== "undefined" && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

export function toggleFullscreen() {
  if (document.fullscreenElement) exitFullscreen();
  else enterFullscreen();
}
