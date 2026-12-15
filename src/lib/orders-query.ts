import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";

export const ORDER_STATUS_OPTIONS = [
  { value: "all", label: "All orders" },
  { value: "unfulfilled", label: "Unfulfilled" },
  { value: "partially_fulfilled", label: "Partially fulfilled" },
  { value: "fulfilled", label: "Fulfilled" },
  { value: "pending", label: "Payment pending" },
  { value: "refunded", label: "Refunded" },
  { value: "cancelled", label: "Cancelled" },
];

export interface OrderQuery {
  userId: string;
  storeIds: string[];
  from: Date | null;
  to: Date | null;
  status: string;
  q: string;
  customerId?: string;
}

function where(f: OrderQuery): SQL {
  const parts: SQL[] = [sql`o.user_id = ${f.userId}`, sql`o.store_id in ${f.storeIds}`];
  if (f.from) parts.push(sql`o.placed_at >= ${f.from.toISOString()}`);
  if (f.to) parts.push(sql`o.placed_at < ${f.to.toISOString()}`);
  if (f.customerId) parts.push(sql`o.customer_id = ${f.customerId}`);
  switch (f.status) {
    case "unfulfilled":
    case "partially_fulfilled":
    case "fulfilled":
    case "cancelled":
      parts.push(sql`o.fulfillment_status = ${f.status}`);
      break;
    case "refunded":
      parts.push(sql`o.payment_status in ('refunded', 'partially_refunded')`);
      break;
    case "pending":
      parts.push(sql`o.payment_status in ('pending', 'authorized', 'partially_paid')`);
      break;
  }
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    parts.push(sql`(o.number ilike ${like} or c.name ilike ${like} or c.email ilike ${like})`);
  }
  return sql.join(parts, sql` and `);
}

const BASE = (f: OrderQuery) => sql`
  from ${schema.orders} o
  left join ${schema.customers} c on c.id = o.customer_id
  left join lateral (
    select sum(quantity) as items,
           sum(quantity * unit_cost_cents) as cogs,
           bool_or(unit_cost_cents is null) as missing_cost
    from ${schema.orderLines} where order_id = o.id
  ) l on true
  where ${where(f)}`;

export async function listOrders(f: OrderQuery, page: number, pageSize: number) {
  if (!f.storeIds.length) return { rows: [], total: 0, revenue: 0 };
  const [{ rows }, agg] = await Promise.all([
    db.execute(sql`
      select o.id, o.number, o.placed_at, o.store_id, o.currency, o.total_cents, o.refunded_cents, o.payment_status, o.fulfillment_status,
             (o.subtotal_cents - o.discount_cents + o.shipping_cents) as rev, coalesce(o.fees_cents, 0) as fees,
             c.name as customer, coalesce(l.items, 0) as items, coalesce(l.cogs, 0) as cogs, coalesce(l.missing_cost, false) as missing_cost
      ${BASE(f)}
      order by o.placed_at desc
      limit ${pageSize} offset ${(page - 1) * pageSize}`),
    db.execute(sql`select count(*) as n,
      sum(case when o.fulfillment_status <> 'cancelled' then o.subtotal_cents - o.discount_cents + o.shipping_cents else 0 end) as revenue
      ${BASE(f)}`),
  ]);
  return {
    rows: rows.map((r) => ({
      id: String(r.id),
      number: String(r.number),
      placedAt: new Date(r.placed_at as string),
      storeId: String(r.store_id),
      currency: String(r.currency),
      total: Number(r.total_cents),
      refunded: Number(r.refunded_cents),
      payment: String(r.payment_status),
      fulfillment: String(r.fulfillment_status),
      customer: (r.customer as string | null) ?? null,
      items: Number(r.items),
      profit: r.fulfillment_status === "cancelled" ? 0 : Number(r.rev) - Number(r.refunded_cents) - Number(r.cogs) - Number(r.fees),
      missingCost: Boolean(r.missing_cost),
    })),
    total: Number(agg.rows[0].n),
    revenue: Number(agg.rows[0].revenue ?? 0),
  };
}

export type OrderRow = Awaited<ReturnType<typeof listOrders>>["rows"][number];
