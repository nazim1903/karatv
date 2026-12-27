import { describe, expect, it } from "vitest";
import { parseM3u } from "./m3u";

const LIST = `\uFEFF#EXTM3U x-tvg-url="https://a.example/g.xml.gz,https://b.example/h.xml"\r
#EXTINF:-1 tvg-id="One.uk" tvg-logo="http://l.example/1.png" group-title="News, World",Channel One, HD\r
http://s.example/one.m3u8|User-Agent=x\r
#EXTINF:-1,No group\r
#EXTGRP:Sport\r
#EXTVLCOPT:http-user-agent=y\r
http://s.example/live/u/p/2.ts\r
#EXTINF:-1 group-title="Films",A Film (2020)\r
http://s.example/movie/3.mkv?token=1\r
#EXTINF:-1 group-title="Shows",A Show S02 E05 The one\r
http://s.example/series/4.mp4\r
#EXTINF:-1 group-title="Films",A Film (2020)\r
http://s.example/movie/3.mkv?token=1\r
#EXTINF:-1,Bad\r
rtmp://nope/1\r
`;

describe("parseM3u", () => {
  const { items, guides } = parseM3u(LIST);
  it("reads channels, films and episodes, once each", () => {
    expect(items.map((i) => [i.kind, i.name, i.group])).toEqual([
      ["live", "Channel One, HD", "News, World"],
      ["live", "No group", "Sport"],
      ["film", "A Film (2020)", "Films"],
      ["episode", "A Show S02 E05 The one", "Shows"],
    ]);
    expect(items[0]).toMatchObject({ epgId: "One.uk", url: "http://s.example/one.m3u8", logo: "http://l.example/1.png" });
    expect(items[2]?.ext).toBe("mkv");
    expect(items[3]).toMatchObject({ show: "A Show", season: 2, episode: 5 });
  });
  it("finds the guides", () => expect(guides).toEqual(["https://a.example/g.xml.gz", "https://b.example/h.xml"]));
  it("gives the same number every time", () => {
    expect(parseM3u(LIST).items[0]?.id).toBe(items[0]?.id);
    expect(items.every((i) => Number.isSafeInteger(i.id))).toBe(true);
  });
  it("finds nothing in a web page", () => expect(parseM3u("<html>no</html>").items).toEqual([]));
});
