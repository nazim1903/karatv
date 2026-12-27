/** Safari on an iPhone, iPad or Mac: plays HLS (.m3u8) itself, but no MKV. */
export function isApple(): boolean {
  return typeof navigator !== "undefined" && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
}
