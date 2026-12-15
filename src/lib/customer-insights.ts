import "server-only";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";

export async function customerInsights(userId: string, ids: string[]) {
  if (!ids.length) return null;
  const live = sql`o.fulfillment_status <> 'cancelled'`;
  const [{ rows: agg }, { rows: back }] = await Promise.all([
    db.execute(sql`
      with per as (
        select o.customer_id, count(*) as n, sum(o.subtotal_cents - o.discount_cents + o.shipping_cents - o.refunded_cents) as spent,
               min(o.placed_at) as first_at,
               (array_agg(o.placed_at order by o.placed_at))[2] as second_at
        from ${schema.orders} o where o.user_id = ${userId} and o.store_id in ${ids} and ${live} and o.customer_id is not null
        group by 1
      )
      select count(*) as customers, count(*) filter (where n > 1) as repeaters,
             coalesce(avg(spent), 0) as ltv, coalesce(sum(spent), 0) as total,
             coalesce(sum(spent) filter (where n > 1), 0) as repeat_revenue,
             percentile_cont(0.5) within group (order by extract(epoch from second_at - first_at) / 86400) filter (where second_at is not null) as median_days,
             coalesce(avg(n), 0) as orders_per_customer
      from per`),
    db.execute(sql`
      with firsts as (
        select distinct on (o.customer_id) o.customer_id, o.id as order_id
        from ${schema.orders} o where o.user_id = ${userId} and o.store_id in ${ids} and ${live} and o.customer_id is not null
        order by o.customer_id, o.placed_at
      ), counts as (
        select o.customer_id, count(*) as n from ${schema.orders} o
        where o.user_id = ${userId} and o.store_id in ${ids} and ${live} and o.customer_id is not null group by 1
      )
      select max(l.title) as title, count(distinct f.customer_id) as buyers,
             count(distinct f.customer_id) filter (where c.n > 1) as returned
      from firsts f join ${schema.orderLines} l on l.order_id = f.order_id join counts c on c.customer_id = f.customer_id
      group by coalesce(l.product_id::text, l.title)
      having count(distinct f.customer_id) >= 5
      order by (count(distinct f.customer_id) filter (where c.n > 1))::float / count(distinct f.customer_id) desc, count(distinct f.customer_id) desc
      limit 5`),
  ]);
  const a = agg[0];
  const customers = Number(a.customers);
  return {
    customers,
    repeatRate: customers ? Number(a.repeaters) / customers : 0,
    ltv: Number(a.ltv),
    repeatRevenueShare: Number(a.total) ? Number(a.repeat_revenue) / Number(a.total) : 0,
    medianDaysToSecond: a.median_days === null ? null : Number(a.median_days),
    ordersPerCustomer: Number(a.orders_per_customer),
    bringBack: back.map((r) => ({ title: String(r.title), buyers: Number(r.buyers), rate: Number(r.buyers) ? Number(r.returned) / Number(r.buyers) : 0 })),
  };
}
