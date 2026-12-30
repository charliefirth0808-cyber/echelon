// The Profit Calculator's maths. No imports, so it runs in the browser and is unit-tested (profit-calc.test.ts).

export interface CalcInput {
  price: number; // what the customer pays for one, in dollars
  cost: number; // product cost per unit
  shipping: number; // what shipping one order costs you
  feePct: number; // payment + platform fees as a percent of the price (2.9 = 2.9%)
  feeFixed: number; // fixed fee per order (0.30)
  adCost: number; // ad spend per sale
  targetMarginPct: number; // margin wanted after ads (20 = 20%)
}

export interface CalcResult {
  fees: number;
  beforeAds: number; // profit per sale before ad spend. Also the most an ad can cost per sale.
  marginBeforeAds: number | null; // share of the price, 0.4 = 40%
  breakEvenRoas: number | null; // sales ÷ ad spend where the ad neither makes nor loses money
  afterAds: number; // profit per sale after ad spend
  marginAfterAds: number | null;
  targetPrice: number | null; // price that leaves the target margin after ads; null when no price can
}

const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

export function calcProfit(raw: CalcInput): CalcResult {
  const i = { price: n(raw.price), cost: n(raw.cost), shipping: n(raw.shipping), feePct: n(raw.feePct) / 100, feeFixed: n(raw.feeFixed), adCost: n(raw.adCost), target: n(raw.targetMarginPct) / 100 };
  const fees = i.price * i.feePct + (i.price > 0 ? i.feeFixed : 0);
  const beforeAds = i.price - i.cost - i.shipping - fees;
  const afterAds = beforeAds - i.adCost;
  // price × (1 − fee% − target) has to cover every fixed cost per sale.
  const left = 1 - i.feePct - i.target;
  return {
    fees,
    beforeAds,
    marginBeforeAds: i.price > 0 ? beforeAds / i.price : null,
    breakEvenRoas: i.price > 0 && beforeAds > 0 ? i.price / beforeAds : null,
    afterAds,
    marginAfterAds: i.price > 0 ? afterAds / i.price : null,
    targetPrice: left > 0 ? (i.cost + i.shipping + i.feeFixed + i.adCost) / left : null,
  };
}
