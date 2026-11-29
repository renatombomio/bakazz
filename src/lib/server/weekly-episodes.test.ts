import { describe, expect, it } from "vitest";
import { getIsoWeekKey, parseAiringPage } from "./weekly-episodes";

describe("weekly episode response contract", () => {
  it("accepts the data object returned directly by requestAniList", () => {
    const payload = { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [] } };
    expect(parseAiringPage(payload)).toEqual(payload.Page);
  });

  it("rejects the outer GraphQL HTTP envelope to catch accidental double data parsing", () => {
    expect(() => parseAiringPage({ data: { Page: { airingSchedules: [] } } }))
      .toThrow("AniList returned an invalid airing schedule response.");
  });

  it("uses ISO week keys across year boundaries", () => {
    expect(getIsoWeekKey(new Date("2026-12-28T12:00:00Z"))).toBe("2026-W53");
    expect(getIsoWeekKey(new Date("2027-01-04T12:00:00Z"))).toBe("2027-W01");
  });
});
