import { describe, expect, it } from "vitest";
import { calcProfit } from "./profit-calc";

const base = { price: 50, cost: 12, shipping: 5, feePct: 2.9, feeFixed: 0.3, adCost: 15, targetMarginPct: 20 };

describe("calcProfit", () => {
  it("works out profit per sale before and after ads", () => {
    const r = calcProfit(base);
    expect(r.fees).toBeCloseTo(1.75);
    expect(r.beforeAds).toBeCloseTo(31.25);
    expect(r.marginBeforeAds).toBeCloseTo(0.625);
    expect(r.afterAds).toBeCloseTo(16.25);
    expect(r.marginAfterAds).toBeCloseTo(0.325);
  });

  it("break-even ROAS is price over profit before ads", () => {
    expect(calcProfit(base).breakEvenRoas).toBeCloseTo(1.6);
    expect(calcProfit({ ...base, cost: 60 }).breakEvenRoas).toBeNull(); // loses money before any ad
  });

  it("finds the price that leaves the target margin after ads", () => {
    const r = calcProfit(base);
    expect(r.targetPrice).toBeCloseTo(32.3 / 0.771);
    // Selling at that price really does leave 20%.
    expect(calcProfit({ ...base, price: r.targetPrice! }).marginAfterAds).toBeCloseTo(0.2);
  });

  it("has no target price when fees and target leave nothing", () => {
    expect(calcProfit({ ...base, feePct: 30, targetMarginPct: 70 }).targetPrice).toBeNull();
  });

  it("treats empty and junk input as zero", () => {
    const r = calcProfit({ price: 0, cost: NaN, shipping: -3, feePct: 0, feeFixed: 0.3, adCost: 0, targetMarginPct: 0 });
    expect(r).toMatchObject({ fees: 0, beforeAds: 0, afterAds: 0, marginBeforeAds: null, breakEvenRoas: null });
  });
});
