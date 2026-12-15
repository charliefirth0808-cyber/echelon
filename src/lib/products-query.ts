import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";

export const PRODUCT_SORTS = [
  { value: "revenue", label: "Revenue" },
  { value: "units", label: "Units sold" },
  { value: "margin", label: "Margin" },
  { value: "price", label: "Price" },
  { value: "inventory", label: "Stock" },
  { value: "title", label: "Name" },
];

export interface ProductQuery {
  userId: string;
  storeIds: string[];
  from: Date | null;
  to: Date | null;
  q: string;
  sort: string;
  cost?: "missing" | "all";
  stock?: "all" | "low" | "out";
  lowAt?: number;
}

const ORDER: Record<string, SQL> = {
  revenue: sql`revenue desc nulls last, x.title`,
  units: sql`units desc nulls last, x.title`,
  margin: sql`margin desc nulls last, x.title`,
  price: sql`x.price_cents desc, x.title`,
  inventory: sql`x.inventory asc nulls last, x.title`,
  title: sql`x.title asc`,
  days_left: sql`days_left asc nulls last, x.title`,
};

export async function listProducts(f: ProductQuery, page: number, pageSize: number) {
  if (!f.storeIds.length) return { rows: [], total: 0, missingCost: 0 };
  const conds: SQL[] = [sql`p.user_id = ${f.userId}`, sql`p.store_id in ${f.storeIds}`];
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    conds.push(sql`(p.title ilike ${like} or p.sku ilike ${like})`);
  }
  if (f.cost === "missing") conds.push(sql`p.cost_cents is null`);
  if (f.stock && f.stock !== "all") conds.push(sql`p.inventory is not null`);
  if (f.stock === "out") conds.push(sql`p.inventory <= 0`);
  const salesWindow = sql.join(
    [
      sql`o.fulfillment_status <> 'cancelled'`,
      ...(f.from ? [sql`o.placed_at >= ${f.from.toISOString()}`] : []),
      ...(f.to ? [sql`o.placed_at < ${f.to.toISOString()}`] : []),
    ],
    sql` and `,
  );
  // Units sold in the last 30 days drive "days of stock left", whatever range is picked.
  const base = sql`
    from ${schema.products} p
    left join lateral (
      select sum(l.quantity) as units, sum(l.quantity * l.unit_price_cents) as revenue
      from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
      where l.product_id = p.id and ${salesWindow}
    ) s on true
    left join lateral (
      select sum(l.quantity) as units30
      from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
      where l.product_id = p.id and o.fulfillment_status <> 'cancelled' and o.placed_at >= now() - interval '30 days'
    ) v on true
    where ${sql.join(conds, sql` and `)}`;
  const lowAt = f.lowAt ?? 5;
  const withCalc = sql`
    select p.*, coalesce(s.units, 0) as units, coalesce(s.revenue, 0) as revenue, coalesce(v.units30, 0) as units30,
      case when p.cost_cents is not null and p.price_cents > 0 then (p.price_cents - p.cost_cents)::float / p.price_cents end as margin,
      case when p.inventory is not null and coalesce(v.units30, 0) > 0 then p.inventory / (v.units30 / 30.0) end as days_left
    ${base}`;
  const stockFilter =
    f.stock === "low" ? sql`where x.inventory > 0 and (x.inventory <= ${lowAt} or (x.days_left is not null and x.days_left < 14))` : sql``;
  const order = ORDER[f.sort] ?? ORDER.revenue;
  const [{ rows }, agg] = await Promise.all([
    db.execute(sql`select * from (${withCalc}) x ${stockFilter} order by ${order} limit ${pageSize} offset ${(page - 1) * pageSize}`),
    db.execute(sql`select count(*) as n, count(*) filter (where x.cost_cents is null) as missing from (${withCalc}) x ${stockFilter}`),
  ]);
  return {
    rows: rows.map((r) => ({
      id: String(r.id),
      storeId: String(r.store_id),
      title: String(r.title),
      sku: (r.sku as string | null) ?? null,
      price: Number(r.price_cents),
      cost: r.cost_cents === null ? null : Number(r.cost_cents),
      inventory: r.inventory === null ? null : Number(r.inventory),
      status: String(r.status),
      imageUrl: (r.image_url as string | null) ?? null,
      listingUrl: (r.listing_url as string | null) ?? null,
      units: Number(r.units),
      revenue: Number(r.revenue),
      units30: Number(r.units30),
      margin: r.margin === null ? null : Number(r.margin),
      daysLeft: r.days_left === null ? null : Number(r.days_left),
    })),
    total: Number(agg.rows[0].n),
    missingCost: Number(agg.rows[0].missing),
  };
}
