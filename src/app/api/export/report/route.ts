import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { byStore, parseStoreFilter } from "@/lib/analytics";
import { getCurrentUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { csvRows, dollars } from "@/lib/csv";
import { addDays, formatYMD } from "@/lib/dates";
import { categoryLabel, expensesBetween, financeSummary, scopeExpenses } from "@/lib/finance";
import { finRange, storeScope } from "@/lib/lists";
import { listProducts } from "@/lib/products-query";

const KINDS = ["pnl", "stores", "products", "customers", "expenses"] as const;

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  await requirePaidAccess();
  const sp = new URL(req.url).searchParams;
  const kind = sp.get("kind") as (typeof KINDS)[number];
  if (!KINDS.includes(kind)) return new NextResponse("Unknown report", { status: 400 });
  const store = sp.get("store") ?? undefined;
  const { stores, ids } = await storeScope(user.id, store);
  const filter = parseStoreFilter(store);
  const range = finRange(sp.get("range") ?? undefined, user.timezone);
  const name = (id: string | null) => (id ? (stores.find((s) => s.id === id)?.name ?? "") : "All stores (shared)");
  const period = `${formatYMD(range.startLocal)} to ${formatYMD(addDays(range.startLocal, range.days - 1))}`;
  let rows: unknown[][] = [];

  if (kind === "pnl") {
    const f = await financeSummary(user.id, ids, filter, range);
    rows = [
      ["Period", period],
      ["Line", "Amount (USD)", "Source"],
      ["Gross sales", dollars(f.gross), "Synced"],
      ["Discounts", dollars(-f.discounts), "Synced"],
      ["Shipping charged", dollars(f.shipping), "Synced"],
      ["Revenue", dollars(f.revenue), "Calculated"],
      ["Refunds", dollars(-f.refunds), "Synced"],
      ["Platform fees", dollars(-f.fees), "Synced"],
      ["Product costs", dollars(-f.cogs), "Synced / entered"],
      ["Gross profit", dollars(f.grossProfit), "Calculated"],
      ...f.byCategory.map((c) => [c.label, dollars(-c.amount), "You entered"]),
      ["Net profit", dollars(f.netProfit), "Calculated"],
      ["Tax collected (not revenue)", dollars(f.tax), "Synced"],
    ];
  } else if (kind === "stores") {
    const [per, hits] = await Promise.all([byStore(user.id, ids, range), expensesBetween(user.id, range.startLocal, addDays(range.startLocal, range.days))]);
    const { included } = scopeExpenses(hits, filter, ids);
    rows = [["Store", "Platform", "Orders", "Revenue", "Refunds", "Gross profit", "Store expenses", "Net profit"]];
    for (const s of stores.filter((x) => ids.includes(x.id))) {
      const r = per.find((p) => p.storeId === s.id);
      const exp = included.filter((h) => h.storeId === s.id).reduce((a, h) => a + h.amount, 0);
      rows.push([s.name, s.platform, r?.orders ?? 0, dollars(r?.revenue ?? 0), dollars(r?.refunds ?? 0), dollars(r?.profit ?? 0), dollars(exp), dollars((r?.profit ?? 0) - exp)]);
    }
  } else if (kind === "products") {
    const res = await listProducts({ userId: user.id, storeIds: ids, from: range.start, to: range.end, q: "", sort: "revenue" }, 1, 10_000);
    rows = [["Product", "SKU", "Store", "Price", "Unit cost", "Units sold", "Revenue", "Stock", "Status"]];
    for (const p of res.rows) rows.push([p.title, p.sku, name(p.storeId), dollars(p.price), p.cost === null ? "" : dollars(p.cost), p.units, dollars(p.revenue), p.inventory ?? "", p.status]);
  } else if (kind === "customers") {
    rows = [["Name", "Email", "Store", "Orders", "Total spent", "First order", "Last order"]];
    if (ids.length) {
      const { rows: r } = await db.execute(sql`
        select c.name, c.email, c.store_id, count(o.id) as orders,
               coalesce(sum(o.subtotal_cents - o.discount_cents + o.shipping_cents - o.refunded_cents), 0) as spent,
               min(o.placed_at) as first_order, max(o.placed_at) as last_order
        from ${schema.customers} c
        left join ${schema.orders} o on o.customer_id = c.id and o.fulfillment_status <> 'cancelled'
        where c.user_id = ${user.id} and c.store_id in ${ids}
        group by c.id order by spent desc limit 50000`);
      for (const c of r)
        rows.push([c.name, c.email, name(String(c.store_id)), c.orders, dollars(Number(c.spent)), c.first_order ? new Date(c.first_order as string).toISOString() : "", c.last_order ? new Date(c.last_order as string).toISOString() : ""]);
    }
  } else if (kind === "expenses") {
    const hits = await expensesBetween(user.id, range.startLocal, addDays(range.startLocal, range.days));
    const { included } = scopeExpenses(hits, filter, ids);
    rows = [["Date", "Category", "Paid to", "Note", "Store", "Repeats", "Amount"]];
    for (const h of included) rows.push([h.date, categoryLabel(h.category), h.vendor, h.note, name(h.storeId), h.repeat === "monthly" ? "Monthly" : "", dollars(h.amount)]);
  }

  return new NextResponse(csvRows(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="echelon-${kind}-${formatYMD(range.startLocal)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
