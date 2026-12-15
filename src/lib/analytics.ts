import "server-only";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { bucketKeys, bucketLabel, type DateRange, type Granularity } from "@/lib/dates";

// All money is integer cents. Definitions (shown to users in the UI):
//   Revenue        = subtotal − discounts + shipping charged, excluding tax, excluding cancelled orders
//   Refunds        = amounts refunded on those orders
//   Est. profit    = revenue − refunds − product costs (known) − platform/payment fees (reported)
// Ad spend and other expenses join the profit figure in Phase 5.

export type StoreFilter = { kind: "all" } | { kind: "store"; id: string } | { kind: "platform"; id: string };

export function parseStoreFilter(v: string | undefined): StoreFilter {
  if (v?.startsWith("store:")) return { kind: "store", id: v.slice(6) };
  if (v?.startsWith("platform:")) return { kind: "platform", id: v.slice(9) };
  return { kind: "all" };
}

export async function userStores(userId: string) {
  return db
    .select({
      id: schema.stores.id,
      name: schema.stores.name,
      platform: schema.stores.platform,
      isDemo: schema.stores.isDemo,
      status: schema.stores.status,
    })
    .from(schema.stores)
    .where(eq(schema.stores.userId, userId))
    .orderBy(schema.stores.createdAt);
}

type StoreRow = Awaited<ReturnType<typeof userStores>>[number];

export function storeIdsFor(stores: StoreRow[], f: StoreFilter) {
  if (f.kind === "store") return stores.filter((s) => s.id === f.id).map((s) => s.id);
  if (f.kind === "platform") return stores.filter((s) => s.platform === f.id).map((s) => s.id);
  return stores.map((s) => s.id);
}

const n = (v: unknown) => Number(v ?? 0);

// Per-order figures, scoped to one user, a set of stores and a time window.
function scopedOrders(userId: string, storeIds: string[], from: Date, to: Date): SQL {
  return sql`
    select o.id, o.store_id, o.placed_at, o.customer_id,
      (o.subtotal_cents - o.discount_cents + o.shipping_cents) as rev,
      o.refunded_cents as ref,
      coalesce(o.fees_cents, 0) as fees,
      coalesce(l.cogs, 0) as cogs,
      coalesce(l.qty, 0) as qty,
      coalesce(l.qty_costed, 0) as qty_costed
    from ${schema.orders} o
    left join lateral (
      select sum(quantity * unit_cost_cents) as cogs,
             sum(quantity) as qty,
             sum(quantity) filter (where unit_cost_cents is not null) as qty_costed
      from ${schema.orderLines} where order_id = o.id
    ) l on true
    where o.user_id = ${userId}
      and o.store_id in ${storeIds}
      and o.fulfillment_status <> 'cancelled'
      and o.placed_at >= ${from.toISOString()}
      and o.placed_at < ${to.toISOString()}`;
}

export interface Totals {
  revenue: number;
  orders: number;
  refunds: number;
  fees: number;
  cogs: number;
  profit: number;
  customers: number;
  aov: number;
  costCoverage: number; // share of units sold that have a known cost, 0..1
}

const EMPTY: Totals = { revenue: 0, orders: 0, refunds: 0, fees: 0, cogs: 0, profit: 0, customers: 0, aov: 0, costCoverage: 1 };

export async function totals(userId: string, storeIds: string[], from: Date, to: Date): Promise<Totals> {
  if (storeIds.length === 0) return EMPTY;
  const { rows } = await db.execute(sql`
    with o as (${scopedOrders(userId, storeIds, from, to)})
    select count(*) as orders, sum(rev) as revenue, sum(ref) as refunds, sum(fees) as fees, sum(cogs) as cogs,
           count(distinct customer_id) as customers, sum(qty) as qty, sum(qty_costed) as qty_costed
    from o`);
  const r = rows[0];
  const revenue = n(r.revenue);
  const orders = n(r.orders);
  const qty = n(r.qty);
  const refunds = n(r.refunds);
  const fees = n(r.fees);
  const cogs = n(r.cogs);
  return {
    revenue,
    orders,
    refunds,
    fees,
    cogs,
    profit: revenue - refunds - cogs - fees,
    customers: n(r.customers),
    aov: orders ? revenue / orders : 0,
    costCoverage: qty ? n(r.qty_costed) / qty : 1,
  };
}

export interface SeriesPoint {
  key: string;
  label: string;
  revenue: number;
  orders: number;
  profit: number;
  prevRevenue: number;
  prevOrders: number;
  prevProfit: number;
}

async function seriesRaw(userId: string, storeIds: string[], from: Date, to: Date, g: Granularity, tz: string) {
  const out = new Map<string, { revenue: number; orders: number; profit: number }>();
  if (storeIds.length === 0) return out;
  const { rows } = await db.execute(sql`
    with o as (${scopedOrders(userId, storeIds, from, to)})
    select to_char(date_trunc(${g}, placed_at at time zone ${tz}), 'YYYY-MM-DD HH24') as k,
           count(*) as orders, sum(rev) as revenue, sum(rev - ref - cogs - fees) as profit
    from o group by 1`);
  for (const r of rows) out.set(String(r.k), { revenue: n(r.revenue), orders: n(r.orders), profit: n(r.profit) });
  return out;
}

export async function series(userId: string, storeIds: string[], range: DateRange, g: Granularity, tz: string): Promise<SeriesPoint[]> {
  const [cur, prev] = await Promise.all([
    seriesRaw(userId, storeIds, range.start, range.end, g, tz),
    seriesRaw(userId, storeIds, range.prevStart, range.prevEnd, g, tz),
  ]);
  const prevDays = Math.round((range.prevEnd.getTime() - range.prevStart.getTime()) / 86400000) || range.days;
  const curKeys = bucketKeys(range.startLocal, range.days, g);
  const prevKeys = bucketKeys(range.prevStartLocal, prevDays, g);
  // Previous period is aligned by position: day 1 against day 1, and so on.
  return curKeys.map((key, i) => {
    const c = cur.get(key);
    const p = prevKeys[i] ? prev.get(prevKeys[i]) : undefined;
    return {
      key,
      label: bucketLabel(key, g),
      revenue: c?.revenue ?? 0,
      orders: c?.orders ?? 0,
      profit: c?.profit ?? 0,
      prevRevenue: p?.revenue ?? 0,
      prevOrders: p?.orders ?? 0,
      prevProfit: p?.profit ?? 0,
    };
  });
}

export async function byStore(userId: string, storeIds: string[], range: DateRange) {
  if (storeIds.length === 0) return [];
  const { rows } = await db.execute(sql`
    with o as (${scopedOrders(userId, storeIds, range.start, range.end)})
    select store_id, count(*) as orders, sum(rev) as revenue, sum(rev - ref - cogs - fees) as profit, sum(ref) as refunds
    from o group by store_id`);
  return rows.map((r) => ({ storeId: String(r.store_id), orders: n(r.orders), revenue: n(r.revenue), profit: n(r.profit), refunds: n(r.refunds) }));
}

async function bestSellers(userId: string, storeIds: string[], range: DateRange, limit = 5) {
  if (storeIds.length === 0) return [];
  const { rows } = await db.execute(sql`
    select coalesce(l.product_id::text, l.title) as k, max(l.title) as title, max(o.store_id::text) as store_id,
           sum(l.quantity) as units, sum(l.quantity * l.unit_price_cents) as revenue
    from ${schema.orderLines} l
    join ${schema.orders} o on o.id = l.order_id
    where o.user_id = ${userId} and o.store_id in ${storeIds}
      and o.fulfillment_status <> 'cancelled'
      and o.placed_at >= ${range.start.toISOString()} and o.placed_at < ${range.end.toISOString()}
    group by 1 order by revenue desc limit ${limit}`);
  return rows.map((r) => ({ title: String(r.title), storeId: String(r.store_id), units: n(r.units), revenue: n(r.revenue) }));
}

async function productCount(userId: string, storeIds: string[]) {
  if (storeIds.length === 0) return 0;
  const { rows } = await db.execute(
    sql`select count(*) as c from ${schema.products} where user_id = ${userId} and store_id in ${storeIds} and status <> 'archived'`,
  );
  return n(rows[0].c);
}

async function recentActivity(userId: string, storeIds: string[], stores: StoreRow[]) {
  const [events, recentOrders] = await Promise.all([
    db
      .select()
      .from(schema.activityEvents)
      .where(eq(schema.activityEvents.userId, userId))
      .orderBy(desc(schema.activityEvents.createdAt))
      .limit(8),
    storeIds.length
      ? db
          .select({
            id: schema.orders.id,
            number: schema.orders.number,
            placedAt: schema.orders.placedAt,
            total: schema.orders.totalCents,
            storeId: schema.orders.storeId,
            payment: schema.orders.paymentStatus,
            fulfillment: schema.orders.fulfillmentStatus,
          })
          .from(schema.orders)
          .where(and(eq(schema.orders.userId, userId), sql`${schema.orders.storeId} in ${storeIds}`))
          .orderBy(desc(schema.orders.placedAt))
          .limit(8)
      : Promise.resolve([]),
  ]);
  const name = (id: string) => stores.find((s) => s.id === id)?.name ?? "Store";
  const items = [
    ...events.map((e) => ({ id: e.id, at: e.createdAt, text: e.message, sub: "Account", tone: e.level })),
    ...recentOrders.map((o) => ({
      id: o.id,
      at: o.placedAt,
      text:
        o.payment === "refunded"
          ? `Refund · ${o.number}`
          : o.fulfillment === "cancelled"
            ? `Cancelled · ${o.number}`
            : `New order ${o.number} · ${formatMoney(o.total, true)}`,
      sub: name(o.storeId),
      tone: o.payment === "refunded" || o.fulfillment === "cancelled" ? ("error" as const) : ("info" as const),
    })),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 8);
}

export function formatMoney(cents: number, exact = false) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: exact ? 2 : 0,
    maximumFractionDigits: exact ? 2 : 0,
  }).format(cents / 100);
}

export function pctChange(cur: number, prev: number): number | null {
  if (!prev) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

export function buildInsights(
  cur: Totals,
  prev: Totals,
  stores: { name: string; revenue: number }[],
  best: { title: string; revenue: number }[],
  rangeLabel: string,
) {
  const out: string[] = [];
  const total = stores.reduce((a, s) => a + s.revenue, 0);
  const withRev = stores.filter((s) => s.revenue > 0).sort((a, b) => b.revenue - a.revenue);
  if (withRev.length >= 2 && total > 0) {
    out.push(`${withRev[0].name} brought in ${Math.round((withRev[0].revenue / total) * 100)}% of your revenue (${rangeLabel.toLowerCase()}).`);
  }
  if (best[0]) out.push(`Your best seller, ${best[0].title}, generated ${formatMoney(best[0].revenue)} in revenue.`);
  const aov = pctChange(cur.aov, prev.aov);
  if (aov !== null && Math.abs(aov) >= 1 && prev.orders > 0) {
    out.push(`Your average order value ${aov > 0 ? "rose" : "fell"} ${Math.abs(aov).toFixed(1)}% to ${formatMoney(cur.aov, true)} compared with the previous period.`);
  }
  if (cur.revenue > 0 && prev.revenue > 0) {
    const r1 = (cur.refunds / cur.revenue) * 100;
    const r0 = (prev.refunds / prev.revenue) * 100;
    if (Math.abs(r1 - r0) >= 0.5) {
      out.push(`Your refund rate ${r1 > r0 ? "rose" : "dropped"} from ${r0.toFixed(1)}% to ${r1.toFixed(1)}%.`);
    }
  }
  return out;
}

export async function dashboardData(opts: {
  userId: string;
  tz: string;
  range: DateRange;
  filter: StoreFilter;
  granularity: Granularity;
}) {
  const { userId, tz, range, filter, granularity } = opts;
  const stores = await userStores(userId);
  const ids = storeIdsFor(stores, filter);
  const [cur, prev, points, perStore, best, products, activity] = await Promise.all([
    totals(userId, ids, range.start, range.end),
    totals(userId, ids, range.prevStart, range.prevEnd),
    series(userId, ids, range, granularity, tz),
    byStore(userId, ids, range),
    bestSellers(userId, ids, range),
    productCount(userId, ids),
    recentActivity(userId, ids, stores),
  ]);
  const comparison = stores
    .filter((s) => ids.includes(s.id))
    .map((s) => {
      const r = perStore.find((p) => p.storeId === s.id);
      return { ...s, revenue: r?.revenue ?? 0, orders: r?.orders ?? 0, profit: r?.profit ?? 0, refunds: r?.refunds ?? 0 };
    })
    .sort((a, b) => b.revenue - a.revenue);
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? "";
  return {
    stores,
    hasStores: stores.length > 0,
    hasDemo: stores.some((s) => s.isDemo),
    cur,
    prev,
    points,
    comparison,
    best: best.map((b) => ({ ...b, storeName: storeName(b.storeId) })),
    products,
    activity,
    insights: buildInsights(cur, prev, comparison, best, range.label),
  };
}
