import { expect, it } from "vitest";
import { smallPoster } from "./tv";

it("asks TMDB for a small poster and leaves other pictures alone", () => {
  expect(smallPoster("https://image.tmdb.org/t/p/w600_and_h900_bestv2/a.jpg")).toBe("https://image.tmdb.org/t/p/w342/a.jpg");
  expect(smallPoster("https://image.tmdb.org/t/p/original/a.jpg")).toBe("https://image.tmdb.org/t/p/w342/a.jpg");
  expect(smallPoster("https://image.tmdb.org/t/p/w185/a.jpg")).toBe("https://image.tmdb.org/t/p/w185/a.jpg");
  expect(smallPoster("http://example.test/original/a.jpg")).toBe("http://example.test/original/a.jpg");
});
