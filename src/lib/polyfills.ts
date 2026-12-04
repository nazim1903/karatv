// Small fill-ins for older TV web engines (Fire Stick / Android TV): no effect on new browsers.
// Called from the app's root (a bare import would be dropped by the build).
export function installPolyfills(): void {
if (typeof AbortSignal !== "undefined" && !("timeout" in AbortSignal)) {
  (AbortSignal as unknown as { timeout: (ms: number) => AbortSignal }).timeout = (ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException("The operation timed out.", "TimeoutError")), ms);
    return c.signal;
  };
}
if (!("hasOwn" in Object)) {
  (Object as unknown as { hasOwn: (o: object, k: PropertyKey) => boolean }).hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
}
if (!Array.prototype.at) {
  Object.defineProperty(Array.prototype, "at", {
    value(this: unknown[], i: number) {
      const n = Math.trunc(i) || 0;
      return this[n < 0 ? this.length + n : n];
    },
    configurable: true,
    writable: true,
  });
}}
