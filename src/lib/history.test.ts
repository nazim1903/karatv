// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { getWatched, saveWatched, startOf } from "./history";

const HOUR = 3600;
const at = (key: string, pos: number, wentOn = false) =>
  saveWatched({ key, pos, dur: HOUR, at: Date.now(), title: "Show · S1 E4", poster: null, ext: "mkv", seriesId: "1" }, wentOn);

describe("where you stopped", () => {
  beforeEach(() => localStorage.clear());

  it("keeps your place when you stop an episode before its last minute", () => {
    at("e-4", HOUR - 150);
    expect(getWatched("e-4")?.done).toBeUndefined();
    expect(startOf("e-4")).toBe(HOUR - 155);
  });
  it("ticks an episode in its last minute", () => {
    at("e-4", HOUR - 20);
    expect(getWatched("e-4")?.done).toBe(true);
  });
  it("ticks an episode left for the next one during the credits, not halfway", () => {
    at("e-4", HOUR - 150, true);
    expect(getWatched("e-4")?.done).toBe(true);
    at("e-5", HOUR / 2, true);
    expect(getWatched("e-5")?.done).toBeUndefined();
  });
  it("still counts a film as watched during its credits", () => {
    at("f-1", HOUR - 150);
    expect(getWatched("f-1")?.done).toBe(true);
  });
});
