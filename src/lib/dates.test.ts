import { describe, expect, it } from "vitest";
import { bucketKeys, resolveRange, zonedMidnight } from "./dates";

const NY = "America/New_York";
// Mon Dec 14 2026, 9:00 AM in New York (14:00 UTC)
const now = new Date("2026-12-14T14:00:00Z");

describe("resolveRange", () => {
  it("today is the user's local day", () => {
    const r = resolveRange("today", NY, now);
    expect(r.start.toISOString()).toBe("2026-12-14T05:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-15T05:00:00.000Z");
    expect(r.prevStart.toISOString()).toBe("2026-12-13T05:00:00.000Z");
    expect(r.days).toBe(1);
  });

  it("late evening UTC is still the earlier local day", () => {
    const r = resolveRange("today", NY, new Date("2026-12-15T03:00:00Z"));
    expect(r.startLocal).toEqual({ y: 2026, m: 12, d: 14 });
  });

  it("last 7 days includes today and compares with the 7 before", () => {
    const r = resolveRange("7d", NY, now);
    expect(r.startLocal).toEqual({ y: 2026, m: 12, d: 8 });
    expect(r.prevEnd.getTime()).toBe(r.start.getTime());
    expect(r.prevStartLocal).toEqual({ y: 2026, m: 12, d: 1 });
  });

  it("this month compares with the same days of last month", () => {
    const r = resolveRange("this_month", NY, now);
    expect(r.startLocal).toEqual({ y: 2026, m: 12, d: 1 });
    expect(r.prevStartLocal).toEqual({ y: 2026, m: 11, d: 1 });
    expect(r.prevEnd.toISOString()).toBe("2026-11-15T05:00:00.000Z");
  });

  it("last month in January wraps the year", () => {
    const r = resolveRange("last_month", NY, new Date("2027-01-10T15:00:00Z"));
    expect(r.startLocal).toEqual({ y: 2026, m: 12, d: 1 });
    expect(r.days).toBe(31);
    expect(r.prevStartLocal).toEqual({ y: 2026, m: 11, d: 1 });
  });

  it("custom ranges are inclusive and fall back when invalid", () => {
    const r = resolveRange("custom", NY, now, { from: "2026-11-01", to: "2026-11-30" });
    expect(r.days).toBe(30);
    expect(resolveRange("custom", NY, now, { from: "2026-12-10", to: "2026-12-01" }).key).toBe("30d");
    expect(resolveRange("custom", NY, now, { from: "nope", to: "2026-12-01" }).key).toBe("30d");
  });

  it("handles DST: Nov 1 2026 local midnight in New York is still EDT", () => {
    expect(zonedMidnight({ y: 2026, m: 11, d: 1 }, NY).toISOString()).toBe("2026-11-01T04:00:00.000Z");
    expect(zonedMidnight({ y: 2026, m: 11, d: 2 }, NY).toISOString()).toBe("2026-11-02T05:00:00.000Z");
  });
});

describe("bucketKeys", () => {
  it("makes hourly, daily, weekly (Monday) and monthly buckets", () => {
    expect(bucketKeys({ y: 2026, m: 12, d: 14 }, 1, "hour")).toHaveLength(24);
    expect(bucketKeys({ y: 2026, m: 12, d: 8 }, 7, "day")[0]).toBe("2026-12-08 00");
    expect(bucketKeys({ y: 2026, m: 12, d: 8 }, 7, "week")).toEqual(["2026-12-07 00", "2026-12-14 00"]);
    expect(bucketKeys({ y: 2026, m: 9, d: 16 }, 90, "month")).toEqual(["2026-09-01 00", "2026-10-01 00", "2026-11-01 00", "2026-12-01 00"]);
  });
});
