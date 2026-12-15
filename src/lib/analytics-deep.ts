import "server-only";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { byStore, totals } from "@/lib/analytics";
import type { DateRange } from "@/lib/dates";

const n = (v: unknown) => Number(v ?? 0);
const live = sql`o.fulfillment_status <> 'cancelled'`;

async function customerMix(userId: string, ids: string[], from: Date, to: Date) {
  const { rows } = await db.execute(sql`
    with cur as (
      select distinct o.customer_id from ${schema.orders} o
      where o.user_id = ${userId} and o.store_id in ${ids} and ${live} and o.customer_id is not null
        and o.placed_at >= ${from.toISOString()} and o.placed_at < ${to.toISOString()}
    )
    select count(*) as total,
           count(*) filter (where exists (
             select 1 from ${schema.orders} p where p.customer_id = cur.customer_id and p.fulfillment_status <> 'cancelled' and p.placed_at < ${from.toISOString()}
           )) as returning
    from cur`);
  const total = n(rows[0].total);
  const returning = n(rows[0].returning);
  return { total, returning, newCustomers: total - returning };
}

async function units(userId: string, ids: string[], from: Date, to: Date) {
  const { rows } = await db.execute(sql`
    select coalesce(sum(l.quantity), 0) as units from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
    where o.user_id = ${userId} and o.store_id in ${ids} and ${live}
      and o.placed_at >= ${from.toISOString()} and o.placed_at < ${to.toISOString()}`);
  return n(rows[0].units);
}

async function patterns(userId: string, ids: string[], range: DateRange, tz: string) {
  const { rows } = await db.execute(sql`
    select extract(isodow from o.placed_at at time zone ${tz}) as dow, extract(hour from o.placed_at at time zone ${tz}) as hr,
           count(*) as orders, sum(o.subtotal_cents - o.discount_cents + o.shipping_cents) as revenue
    from ${schema.orders} o
    where o.user_id = ${userId} and o.store_id in ${ids} and ${live}
      and o.placed_at >= ${range.start.toISOString()} and o.placed_at < ${range.end.toISOString()}
    group by 1, 2`);
  const byDay = Array.from({ length: 7 }, () => ({ orders: 0, revenue: 0 }));
  const byHour = Array.from({ length: 24 }, () => ({ orders: 0, revenue: 0 }));
  for (const r of rows) {
    const d = n(r.dow) - 1;
    const h = n(r.hr);
    byDay[d].orders += n(r.orders);
    byDay[d].revenue += n(r.revenue);
    byHour[h].orders += n(r.orders);
    byHour[h].revenue += n(r.revenue);
  }
  return { byDay, byHour };
}

async function productMovers(userId: string, ids: string[], range: DateRange) {
  const { rows } = await db.execute(sql`
    select coalesce(l.product_id::text, l.title) as k, max(l.title) as title, max(o.store_id::text) as store_id,
           sum(l.quantity * l.unit_price_cents) filter (where o.placed_at >= ${range.start.toISOString()}) as cur,
           sum(l.quantity * l.unit_price_cents) filter (where o.placed_at < ${range.start.toISOString()}) as prev,
           sum(l.quantity) filter (where o.placed_at >= ${range.start.toISOString()}) as units,
           sum(case when o.refunded_cents > 0 and o.placed_at >= ${range.start.toISOString()} then l.quantity else 0 end) as refunded_units
    from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
    where o.user_id = ${userId} and o.store_id in ${ids} and ${live}
      and o.placed_at >= ${range.prevStart.toISOString()} and o.placed_at < ${range.end.toISOString()}
    group by 1`);
  return rows
    .map((r) => ({ title: String(r.title), storeId: String(r.store_id), cur: n(r.cur), prev: n(r.prev), units: n(r.units), refundedUnits: n(r.refunded_units) }))
    .filter((p) => p.cur > 0 || p.prev > 0);
}

export async function analyticsData(userId: string, ids: string[], range: DateRange, tz: string) {
  if (!ids.length) return null;
  const [cur, prev, mixCur, mixPrev, uCur, uPrev, pat, movers, storesCur, storesPrev] = await Promise.all([
    totals(userId, ids, range.start, range.end),
    totals(userId, ids, range.prevStart, range.prevEnd),
    customerMix(userId, ids, range.start, range.end),
    customerMix(userId, ids, range.prevStart, range.prevEnd),
    units(userId, ids, range.start, range.end),
    units(userId, ids, range.prevStart, range.prevEnd),
    patterns(userId, ids, range, tz),
    productMovers(userId, ids, range),
    byStore(userId, ids, range),
    byStore(userId, ids, { ...range, start: range.prevStart, end: range.prevEnd }),
  ]);
  return { cur, prev, mixCur, mixPrev, uCur, uPrev, pat, movers, storesCur, storesPrev };
}
