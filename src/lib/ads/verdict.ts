// Keep / watch / kill for one ad, from the numbers the member types in.
// No database or server imports here, so the rules are unit-tested (verdict.test.ts).

export const AD_PLATFORMS = [
  { value: "meta", label: "Meta (Facebook & Instagram)" },
  { value: "tiktok", label: "TikTok" },
  { value: "google", label: "Google" },
  { value: "pinterest", label: "Pinterest" },
  { value: "snapchat", label: "Snapchat" },
  { value: "other", label: "Other" },
] as const;
export const platformLabel = (p: string) => AD_PLATFORMS.find((x) => x.value === p)?.label ?? p;

export type AdVerdict = "keep" | "watch" | "kill" | "needs_margin";

export const AD_VERDICT_META: Record<AdVerdict, { label: string; tone: string; action: string }> = {
  keep: { label: "Keep", tone: "text-brand-bright bg-brand/15 border-brand/40", action: "Paying for itself. Leave it running" },
  watch: { label: "Watch", tone: "text-sky-300 bg-sky-400/10 border-sky-400/40", action: "Not enough to decide yet" },
  kill: { label: "Kill", tone: "text-red-300 bg-red-500/10 border-red-500/40", action: "Costing more than it earns. Turn it off" },
  needs_margin: { label: "Add margin", tone: "text-muted bg-white/5 border-white/15", action: "Needs a margin to get a verdict" },
};

/** Keep needs ROAS this far above break-even, so a small dip doesn't turn it into a loss. */
export const KEEP_BUFFER = 1.2;
/** ...and at least this many orders, so one lucky sale isn't called a winner. */
export const KEEP_MIN_ORDERS = 3;
/** Kill once spend reaches this many times what one sale earns, if the ad still isn't breaking even. */
export const KILL_SPEND_MULTIPLE = 2;

export interface AdNumbers {
  spend: number; // cents
  revenue: number; // cents of sales the ad brought in
  orders: number;
  /** Share of each sales dollar left after product cost and fees, before ads (0.4 = 40%). Null when unknown. */
  margin: number | null;
  /** Price of the advertised product, used to size the budget while there are no sales yet. */
  priceCents?: number | null;
}

export interface AdJudgement {
  verdict: AdVerdict;
  reasons: string[];
  roas: number | null; // sales ÷ spend
  breakEvenRoas: number | null; // the ROAS where the ad neither makes nor loses money
  profit: number | null; // cents left after product cost, fees and the ad spend
  maxCostPerOrder: number | null; // cents: what one sale earns before ads
}

const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(cents) / 100);
const x = (n: number) => `${n.toFixed(2)}×`;

export function judgeAd(n: AdNumbers): AdJudgement {
  const roas = n.spend > 0 ? n.revenue / n.spend : null;
  if (n.margin == null) {
    return { verdict: "needs_margin", reasons: ["Link a product that has a cost, or type your margin"], roas, breakEvenRoas: null, profit: null, maxCostPerOrder: null };
  }
  const profit = Math.round(n.revenue * n.margin) - n.spend;
  if (n.margin <= 0) {
    return { verdict: "kill", reasons: ["The product loses money before ad spend, so no ad can pay for itself"], roas, breakEvenRoas: null, profit, maxCostPerOrder: null };
  }
  const breakEvenRoas = 1 / n.margin;
  const perSale = n.orders > 0 && n.revenue > 0 ? (n.revenue / n.orders) * n.margin : n.priceCents ? n.priceCents * n.margin : null;
  const base = { roas, breakEvenRoas, profit, maxCostPerOrder: perSale == null ? null : Math.round(perSale) };
  const killAt = perSale == null ? null : KILL_SPEND_MULTIPLE * perSale;

  if (n.spend <= 0) return { ...base, verdict: "watch", reasons: ["No spend entered yet"] };

  if (n.orders <= 0 || n.revenue <= 0) {
    if (killAt == null) return { ...base, verdict: "watch", reasons: [`${usd(n.spend)} spent, no sales yet`] };
    if (n.spend >= killAt) {
      return { ...base, verdict: "kill", reasons: [`${usd(n.spend)} spent with no sales`, `One sale earns about ${usd(perSale!)} before ads, and it has used ${KILL_SPEND_MULTIPLE} of those`] };
    }
    return { ...base, verdict: "watch", reasons: ["No sales yet", `Kill it if spend reaches ${usd(killAt)} with none`] };
  }

  const line = `ROAS ${x(roas!)} against a ${x(breakEvenRoas)} break-even`;
  if (roas! >= breakEvenRoas * KEEP_BUFFER) {
    if (n.orders >= KEEP_MIN_ORDERS) return { ...base, verdict: "keep", reasons: [line, `Made ${usd(profit)} after ad spend`] };
    return { ...base, verdict: "watch", reasons: [line, `Only ${n.orders} order${n.orders === 1 ? "" : "s"} so far. Wait for ${KEEP_MIN_ORDERS} before trusting it`] };
  }
  if (roas! >= breakEvenRoas) return { ...base, verdict: "watch", reasons: [line, `Just above break-even: ${usd(profit)} after ad spend`] };
  if (n.spend >= killAt!) return { ...base, verdict: "kill", reasons: [line, `Lost ${usd(profit)} after ad spend`] };
  return { ...base, verdict: "watch", reasons: [line, `Down ${usd(profit)} so far, on too little spend to be sure`] };
}

export type MarginSource = "typed" | "sales" | "price" | null;

/**
 * Which margin an ad's break-even uses: the one typed on the ad, else the linked product's real
 * margin from recent sales (after cost, fees and refunds), else its price minus its cost.
 */
export function resolveMargin(o: { marginPct: number | null; salesMargin?: number | null; priceCents?: number | null; costCents?: number | null }): { margin: number | null; source: MarginSource } {
  if (o.marginPct != null) return { margin: o.marginPct / 100, source: "typed" };
  if (o.salesMargin != null) return { margin: o.salesMargin, source: "sales" };
  if (o.costCents != null && o.priceCents != null && o.priceCents > 0) return { margin: (o.priceCents - o.costCents) / o.priceCents, source: "price" };
  return { margin: null, source: null };
}

/** "$1,234.50" → 123450. Null when it isn't a non-negative amount. */
export function parseCents(v: unknown, max = 100_000_000_00): number | null {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents <= max ? cents : null;
}

/** A whole number from 0 up to max, or null. */
export function parseCount(v: unknown, max = 1_000_000): number | null {
  const s = String(v ?? "").replace(/[,\s]/g, "");
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n <= max ? n : null;
}
