import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const n = (v: unknown) => Number(v ?? 0);

export type Verdict = "scale" | "fix" | "kill" | "watch" | "needs_cost";

export interface ProductStat {
  id: string;
  storeId: string;
  title: string;
  imageUrl: string | null;
  priceCents: number;
  costCents: number | null;
  inventory: number | null;
  units30: number;
  unitsPrev30: number;
  revenue30: number;
  refunds30: number;
  fees30: number;
  cogs30: number;
  profit30: number;
  margin: number | null; // profit / revenue, 0..1 (can be negative)
  refundRate: number; // refunds / revenue
  trend: number | null; // change in units vs the 30 days before
  perDay: number; // units sold per day over the last 30 days
  daysLeft: number | null;
  score: number; // 0..100
  verdict: Verdict;
  reasons: string[];
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** Per-product numbers for the last 30 days vs the 30 before, across the given stores. */
export async function productStats(userId: string, storeIds: string[]): Promise<ProductStat[]> {
  if (!storeIds.length) return [];
  const now = Date.now();
  const d30 = new Date(now - 30 * 86400_000).toISOString();
  const d60 = new Date(now - 60 * 86400_000).toISOString();
  // Order-level refunds and fees are shared out across an order's lines by their share of the subtotal.
  const { rows } = await db.execute(sql`
    with lines as (
      select l.product_id, o.placed_at >= ${d30} as recent, l.quantity as qty,
             l.quantity * l.unit_price_cents as rev,
             l.quantity * coalesce(l.unit_cost_cents, p.cost_cents) as cogs,
             case when o.subtotal_cents > 0 then (l.quantity * l.unit_price_cents)::float / o.subtotal_cents else 0 end as share,
             o.refunded_cents, coalesce(o.fees_cents, 0) as fees
      from ${schema.orderLines} l
      join ${schema.orders} o on o.id = l.order_id
      left join ${schema.products} p on p.id = l.product_id
      where o.user_id = ${userId} and o.store_id in ${storeIds}
        and o.fulfillment_status <> 'cancelled' and o.placed_at >= ${d60} and l.product_id is not null
    )
    select p.id, p.store_id, p.title, p.image_url, p.price_cents, p.cost_cents, p.inventory,
      coalesce(sum(lines.qty) filter (where lines.recent), 0) as units30,
      coalesce(sum(lines.qty) filter (where not lines.recent), 0) as units_prev,
      coalesce(sum(lines.rev) filter (where lines.recent), 0) as rev30,
      coalesce(sum(lines.refunded_cents * lines.share) filter (where lines.recent), 0) as ref30,
      coalesce(sum(lines.fees * lines.share) filter (where lines.recent), 0) as fees30,
      coalesce(sum(lines.cogs) filter (where lines.recent), 0) as cogs30
    from ${schema.products} p
    left join lines on lines.product_id = p.id
    where p.user_id = ${userId} and p.store_id in ${storeIds} and p.status <> 'archived'
    group by p.id
    having coalesce(sum(lines.qty), 0) > 0 or p.inventory is not null`);

  return rows.map((r) => {
    const units30 = n(r.units30);
    const unitsPrev30 = n(r.units_prev);
    const revenue30 = n(r.rev30);
    const refunds30 = Math.round(n(r.ref30));
    const fees30 = Math.round(n(r.fees30));
    const cogs30 = n(r.cogs30);
    const costCents = r.cost_cents == null ? null : n(r.cost_cents);
    const inventory = r.inventory == null ? null : n(r.inventory);
    const profit30 = revenue30 - refunds30 - fees30 - cogs30;
    const margin = revenue30 > 0 && costCents != null ? profit30 / revenue30 : costCents != null && n(r.price_cents) > 0 ? (n(r.price_cents) - costCents) / n(r.price_cents) : null;
    const refundRate = revenue30 > 0 ? refunds30 / revenue30 : 0;
    const trend = unitsPrev30 > 0 ? (units30 - unitsPrev30) / unitsPrev30 : units30 > 0 ? null : null;
    const perDay = units30 / 30;
    const daysLeft = inventory == null ? null : perDay > 0 ? inventory / perDay : null;
    const stat: ProductStat = {
      id: String(r.id),
      storeId: String(r.store_id),
      title: String(r.title),
      imageUrl: (r.image_url as string | null) ?? null,
      priceCents: n(r.price_cents),
      costCents,
      inventory,
      units30,
      unitsPrev30,
      revenue30,
      refunds30,
      fees30,
      cogs30,
      profit30,
      margin,
      refundRate,
      trend,
      perDay,
      daysLeft,
      score: 0,
      verdict: "watch",
      reasons: [],
    };
    judge(stat);
    return stat;
  });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Scale / Fix / Kill rules. Kept simple and explainable: every verdict lists its reasons. */
function judge(s: ProductStat) {
  const r: string[] = [];
  const marginPts = s.margin == null ? 0 : clamp(s.margin / 0.5) * 40;
  const trendPts = s.trend == null ? (s.units30 > 0 ? 12 : 0) : clamp((s.trend + 0.5) / 1) * 20;
  const volumePts = clamp(Math.log10(1 + s.units30) / 2) * 20;
  const refundPts = clamp(1 - s.refundRate / 0.1) * 20;
  s.score = Math.round(marginPts + trendPts + volumePts + refundPts);

  if (s.costCents == null) {
    s.verdict = "needs_cost";
    r.push("Add the product cost to see real profit");
    s.reasons = r;
    return;
  }
  const noSales = s.units30 === 0 && s.unitsPrev30 === 0;
  if (noSales) {
    s.verdict = "kill";
    r.push("No sales in 60 days");
    if (s.inventory && s.inventory > 0) r.push(`${s.inventory} units sitting in stock`);
  } else if (s.margin != null && s.margin < 0) {
    s.verdict = "kill";
    r.push(`Losing money: ${pct(s.margin)} margin`);
  } else if (s.trend != null && s.trend <= -0.6 && s.units30 < 3) {
    s.verdict = "kill";
    r.push(`Sales down ${pct(-s.trend)} and nearly stopped`);
  } else if ((s.margin != null && s.margin < 0.15) || s.refundRate > 0.08) {
    s.verdict = "fix";
    if (s.margin != null && s.margin < 0.15) r.push(`Thin margin: ${pct(s.margin)}. Raise the price or find a cheaper supplier`);
    if (s.refundRate > 0.08) r.push(`High refunds: ${pct(s.refundRate)} of revenue. Check quality and the listing`);
  } else if (s.margin != null && s.margin >= 0.3 && (s.trend == null || s.trend >= 0) && s.units30 >= 5 && s.refundRate < 0.05) {
    s.verdict = "scale";
    r.push(`Strong margin: ${pct(s.margin)}`);
    r.push(s.trend == null ? `${s.units30} sold in 30 days` : `Sales ${s.trend >= 0 ? "up" : "down"} ${pct(Math.abs(s.trend))}`);
    r.push("Low refunds");
  } else {
    s.verdict = "watch";
    if (s.units30 < 5) r.push(`Only ${s.units30} sold in 30 days. Needs more data`);
    if (s.trend != null && s.trend < 0) r.push(`Sales down ${pct(-s.trend)}`);
    if (s.margin != null) r.push(`${pct(s.margin)} margin`);
  }
  s.reasons = r;
}

export const VERDICT_META: Record<Verdict, { label: string; tone: string; action: string }> = {
  scale: { label: "Scale", tone: "text-brand-bright bg-brand/15 border-brand/40", action: "Spend more on what's working" },
  fix: { label: "Fix", tone: "text-amber-300 bg-amber-400/10 border-amber-400/40", action: "Worth keeping, but fix the problem" },
  kill: { label: "Kill", tone: "text-red-300 bg-red-500/10 border-red-500/40", action: "Stop spending time and money here" },
  watch: { label: "Watch", tone: "text-sky-300 bg-sky-400/10 border-sky-400/40", action: "Keep testing before you decide" },
  needs_cost: { label: "Add cost", tone: "text-muted bg-white/5 border-white/15", action: "Add a cost to get a verdict" },
};

// ---- Restock ----

export interface RestockRow extends ProductStat {
  leadTimeDays: number;
  coverDays: number;
  status: "now" | "soon" | "ok" | "no_sales";
  reorderBy: Date | null;
  suggestQty: number;
  suggestCost: number | null;
}

export async function restockRows(userId: string, stats: ProductStat[]): Promise<RestockRow[]> {
  const tracked = stats.filter((s) => s.inventory != null);
  const plans = tracked.length
    ? await db.select().from(schema.productPlans).where(inArray(schema.productPlans.productId, tracked.map((s) => s.id)))
    : [];
  const byId = new Map(plans.map((p) => [p.productId, p]));
  return tracked
    .map((s) => {
      const plan = byId.get(s.id);
      const leadTimeDays = plan?.leadTimeDays ?? 12;
      const coverDays = plan?.coverDays ?? 30;
      if (s.perDay <= 0 || s.daysLeft == null) {
        return { ...s, leadTimeDays, coverDays, status: "no_sales" as const, reorderBy: null, suggestQty: 0, suggestCost: null };
      }
      const daysUntilReorder = s.daysLeft - leadTimeDays;
      const status = daysUntilReorder <= 0 ? ("now" as const) : daysUntilReorder <= 7 ? ("soon" as const) : ("ok" as const);
      const reorderBy = new Date(Date.now() + Math.max(0, daysUntilReorder) * 86400_000);
      const suggestQty = Math.max(0, Math.ceil(s.perDay * (leadTimeDays + coverDays) - (s.inventory ?? 0)));
      return { ...s, leadTimeDays, coverDays, status, reorderBy, suggestQty, suggestCost: s.costCents != null ? suggestQty * s.costCents : null };
    })
    .sort((a, b) => (a.daysLeft ?? 1e9) - a.leadTimeDays - ((b.daysLeft ?? 1e9) - b.leadTimeDays));
}

export async function plannerSettings(userId: string) {
  const [row] = await db.select().from(schema.plannerSettings).where(eq(schema.plannerSettings.userId, userId));
  return { cashOnHandCents: row?.cashOnHandCents ?? 0, payoutDelayDays: row?.payoutDelayDays ?? 3, saved: Boolean(row) };
}
