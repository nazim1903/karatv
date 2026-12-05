import { parseXmltv, type GuideTable } from "./guide-parse";

/** Background: the guide files' text in, the programme table out (keeps the remote quick). */
self.onmessage = (e: MessageEvent<{ texts: string[]; now: number }>) => {
  const table: GuideTable = {};
  for (const t of e.data.texts) {
    try {
      parseXmltv(t, e.data.now, table);
    } catch {
      /* a broken guide file: skip it */
    }
  }
  (self as unknown as Worker).postMessage(table);
};
