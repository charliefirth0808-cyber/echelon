import { describe, expect, it } from "vitest";
import { judgeAd, parseCents, parseCount, resolveMargin } from "./verdict";

// 40% margin: break-even ROAS is 2.5×. A $50 sale earns $20 before ads.
const m = 0.4;

describe("judgeAd", () => {
  it("keeps an ad that is clearly above break-even with enough orders", () => {
    const j = judgeAd({ spend: 100_00, revenue: 400_00, orders: 8, margin: m });
    expect(j.verdict).toBe("keep");
    expect(j.breakEvenRoas).toBeCloseTo(2.5);
    expect(j.roas).toBeCloseTo(4);
    expect(j.profit).toBe(60_00);
    expect(j.reasons.join(" ")).toContain("ROAS 4.00× against a 2.50× break-even");
  });

  it("watches a strong ROAS that rests on fewer than 3 orders", () => {
    const j = judgeAd({ spend: 20_00, revenue: 100_00, orders: 2, margin: m });
    expect(j.verdict).toBe("watch");
    expect(j.reasons.join(" ")).toContain("Only 2 orders");
  });

  it("watches an ad that is above break-even but inside the 20% buffer", () => {
    const j = judgeAd({ spend: 100_00, revenue: 270_00, orders: 6, margin: m });
    expect(j.verdict).toBe("watch");
    expect(j.profit).toBe(8_00);
  });

  it("kills an ad below break-even once it has spent twice what a sale earns", () => {
    const j = judgeAd({ spend: 100_00, revenue: 150_00, orders: 3, margin: m });
    expect(j.verdict).toBe("kill");
    expect(j.profit).toBe(-40_00);
    expect(j.reasons.join(" ")).toContain("Lost $40.00");
  });

  it("only watches an ad below break-even on very little spend", () => {
    const j = judgeAd({ spend: 30_00, revenue: 50_00, orders: 1, margin: m });
    expect(j.verdict).toBe("watch");
  });

  it("with no sales, watches until spend reaches twice what one sale earns, then kills", () => {
    const early = judgeAd({ spend: 39_00, revenue: 0, orders: 0, margin: m, priceCents: 50_00 });
    expect(early.verdict).toBe("watch");
    expect(early.reasons.join(" ")).toContain("$40.00");
    const late = judgeAd({ spend: 40_00, revenue: 0, orders: 0, margin: m, priceCents: 50_00 });
    expect(late.verdict).toBe("kill");
  });

  it("with no sales and no product price, can't set a kill point", () => {
    expect(judgeAd({ spend: 500_00, revenue: 0, orders: 0, margin: m }).verdict).toBe("watch");
  });

  it("asks for a margin when there is none, and still reports ROAS", () => {
    const j = judgeAd({ spend: 50_00, revenue: 100_00, orders: 2, margin: null });
    expect(j.verdict).toBe("needs_margin");
    expect(j.roas).toBeCloseTo(2);
    expect(j.breakEvenRoas).toBeNull();
  });

  it("kills when the product loses money before ads", () => {
    expect(judgeAd({ spend: 10_00, revenue: 500_00, orders: 10, margin: -0.1 }).verdict).toBe("kill");
  });

  it("watches an ad with nothing entered", () => {
    const j = judgeAd({ spend: 0, revenue: 0, orders: 0, margin: m });
    expect(j.verdict).toBe("watch");
    expect(j.roas).toBeNull();
  });
});

describe("resolveMargin", () => {
  it("prefers the typed margin, then real sales, then price minus cost", () => {
    expect(resolveMargin({ marginPct: 35, salesMargin: 0.5, priceCents: 100, costCents: 10 })).toEqual({ margin: 0.35, source: "typed" });
    expect(resolveMargin({ marginPct: null, salesMargin: 0.5, priceCents: 100, costCents: 10 })).toEqual({ margin: 0.5, source: "sales" });
    expect(resolveMargin({ marginPct: null, priceCents: 50_00, costCents: 30_00 })).toEqual({ margin: 0.4, source: "price" });
    expect(resolveMargin({ marginPct: null, priceCents: 50_00, costCents: null })).toEqual({ margin: null, source: null });
  });
});

describe("input parsing", () => {
  it("reads money the way people type it", () => {
    expect(parseCents("$1,234.50")).toBe(123450);
    expect(parseCents("0")).toBe(0);
    expect(parseCents("19.999")).toBe(2000);
    expect(parseCents("-5")).toBeNull();
    expect(parseCents("abc")).toBeNull();
    expect(parseCents("")).toBeNull();
    expect(parseCents("1e9")).toBeNull();
  });
  it("reads whole-number counts only", () => {
    expect(parseCount("12")).toBe(12);
    expect(parseCount("1,200")).toBe(1200);
    expect(parseCount("1.5")).toBeNull();
    expect(parseCount("-1")).toBeNull();
  });
});
