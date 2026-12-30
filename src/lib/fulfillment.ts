import "server-only";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";

export const LATE_DAY_OPTIONS = [1, 2, 3, 5, 7];
export const DEFAULT_LATE_DAYS = 3;

/** Paid orders that still haven't fully shipped `days` or more days after they were placed, oldest first. */
export async function lateOrders(userId: string, storeIds: string[], days: number, limit = 200) {
  if (!storeIds.length) return { rows: [], total: 0, value: 0 };
  const from = sql`
    from ${schema.orders} o left join ${schema.customers} c on c.id = o.customer_id
    where o.user_id = ${userId} and o.store_id in ${storeIds}
      and o.payment_status in ('paid', 'partially_refunded')
      and o.fulfillment_status in ('unfulfilled', 'partially_fulfilled')
      and o.placed_at <= now() - make_interval(days => ${days})`;
  const [{ rows }, agg] = await Promise.all([
    db.execute(sql`
      select o.id, o.number, o.placed_at, o.store_id, o.currency, o.total_cents, o.fulfillment_status, c.name as customer,
             floor(extract(epoch from now() - o.placed_at) / 86400)::int as waiting
      ${from} order by o.placed_at asc limit ${limit}`),
    db.execute(sql`select count(*)::int as n, coalesce(sum(o.total_cents - o.refunded_cents), 0)::bigint as value ${from}`),
  ]);
  return {
    rows: rows.map((r) => ({
      id: String(r.id),
      number: String(r.number),
      placedAt: new Date(r.placed_at as string),
      storeId: String(r.store_id),
      currency: String(r.currency),
      total: Number(r.total_cents),
      fulfillment: String(r.fulfillment_status),
      customer: (r.customer as string | null) ?? null,
      waiting: Number(r.waiting),
    })),
    total: Number(agg.rows[0].n),
    value: Number(agg.rows[0].value),
  };
}
