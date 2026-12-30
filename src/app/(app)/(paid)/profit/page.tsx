import Link from "next/link";
import { sql } from "drizzle-orm";
import { TrendingUp } from "lucide-react";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters } from "@/components/list/filters";
import { platformById } from "@/integrations/registry";
import { byStore, parseStoreFilter, series } from "@/lib/analytics";
import { requireUser } from "@/lib/auth/session";
import { addDays } from "@/lib/dates";
import { expenseBucket, expensesBetween, financeSummary, scopeExpenses } from "@/lib/finance";
import { FIN_RANGES, finRange, money, storeScope } from "@/lib/lists";
import { ProfitChart } from "./profit-chart";

export const metadata = { title: "Profit" };

type Search = { range?: string; store?: string };

export default async function ProfitPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  const range = finRange(sp.range, user.timezone);
  const filter = parseStoreFilter(sp.store);

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Profit" tab="/profit" />
        <EmptyState icon={TrendingUp} title="No profit to track yet" body="Connect a store and add your product costs and expenses to see profit per product, per store and over time." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }

  const g = range.days > 62 ? "week" : "day";
  const endL = addDays(range.startLocal, range.days);
  const [summary, points, perStore, hits, products] = await Promise.all([
    financeSummary(user.id, ids, filter, range),
    series(user.id, ids, range, g, user.timezone),
    byStore(user.id, ids, range),
    expensesBetween(user.id, range.startLocal, endL),
    ids.length
      ? db.execute(sql`
          select coalesce(l.product_id::text, l.title) as k, max(l.title) as title, max(o.store_id::text) as store_id,
                 sum(l.quantity) as units, sum(l.quantity * l.unit_price_cents) as revenue,
                 sum(l.quantity * coalesce(l.unit_cost_cents, 0)) as cogs,
                 bool_or(l.unit_cost_cents is null) as missing
          from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
          where o.user_id = ${user.id} and o.store_id in ${ids} and o.fulfillment_status <> 'cancelled'
            and o.placed_at >= ${range.start.toISOString()} and o.placed_at < ${range.end.toISOString()}
          group by 1 order by (sum(l.quantity * l.unit_price_cents) - sum(l.quantity * coalesce(l.unit_cost_cents, 0))) desc limit 50`)
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);

  const { included } = scopeExpenses(hits, filter, ids);
  const expByBucket = new Map<string, number>();
  for (const h of included) {
    const k = expenseBucket(h.date, g);
    expByBucket.set(k, (expByBucket.get(k) ?? 0) + h.amount);
  }
  const chart = points.map((p) => ({ label: p.label, gross: p.profit, net: p.profit - (expByBucket.get(p.key) ?? 0) }));
  const storeExp = new Map<string, number>();
  for (const h of included) if (h.storeId) storeExp.set(h.storeId, (storeExp.get(h.storeId) ?? 0) + h.amount);
  const shared = included.filter((h) => !h.storeId).reduce((a, h) => a + h.amount, 0);
  const storeRows = stores
    .filter((s) => ids.includes(s.id))
    .map((s) => {
      const r = perStore.find((p) => p.storeId === s.id);
      const exp = storeExp.get(s.id) ?? 0;
      const gross = r?.profit ?? 0;
      return { ...s, revenue: r?.revenue ?? 0, orders: r?.orders ?? 0, gross, exp, net: gross - exp };
    })
    .sort((a, b) => b.net - a.net);
  const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
  const store = (id: string) => stores.find((s) => s.id === id);

  return (
    <>
      <PageHeader title="Profit" tab="/profit" subtitle={`${range.label} · net profit ${money(summary.netProfit)} on ${money(summary.revenue)} revenue (${pct(summary.netProfit, summary.revenue)} margin)`} />
      <ListFilters action="/profit" store={sp.store} stores={stores} selects={[{ name: "range", label: "Period", value: range.key, options: FIN_RANGES }]} />
      {summary.costCoverage < 1 && (
        <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">
          {Math.round((1 - summary.costCoverage) * 100)}% of units sold have no product cost, so profit is overstated.{" "}
          <Link href="/products?cost=missing" className="font-semibold underline">
            Add costs
          </Link>
        </p>
      )}
      <section className="glass flex flex-col gap-3 p-5">
        <h2 className="font-display text-lg font-semibold">Profit over time</h2>
        <ProfitChart points={chart} />
        <p className="text-xs text-faint">
          Gross profit = revenue − refunds − fees − product costs. Net profit also subtracts the expenses you enter in{" "}
          <Link href="/finances" className="text-brand-soft hover:underline">
            Summary &amp; expenses
          </Link>
          , on the day you entered them.
        </p>
      </section>

      <section className="glass overflow-x-auto">
        <h2 className="px-4 pt-4 font-display text-base font-semibold">By store</h2>
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Store</th>
              <th scope="col" className="num">Orders</th>
              <th scope="col" className="num">Revenue</th>
              <th scope="col" className="num">Gross profit</th>
              <th scope="col" className="num">Store expenses</th>
              <th scope="col" className="num">Net profit</th>
              <th scope="col" className="num">Margin</th>
            </tr>
          </thead>
          <tbody>
            {storeRows.map((s) => {
              const plat = platformById(s.platform);
              return (
                <tr key={s.id}>
                  <td className="whitespace-nowrap">
                    <span className="mr-1.5 font-bold" style={{ color: plat?.tint }}>
                      {plat?.letter}
                    </span>
                    {s.name}
                  </td>
                  <td className="num">{s.orders.toLocaleString("en-US")}</td>
                  <td className="num">{money(s.revenue)}</td>
                  <td className="num">{money(s.gross)}</td>
                  <td className="num">{s.exp ? `−${money(s.exp)}` : "—"}</td>
                  <td className={`num font-semibold ${s.net < 0 ? "text-danger" : ""}`}>{money(s.net)}</td>
                  <td className="num">{pct(s.net, s.revenue)}</td>
                </tr>
              );
            })}
            {shared > 0 && (
              <tr>
                <td className="text-muted">Shared expenses</td>
                <td className="num" />
                <td className="num" />
                <td className="num" />
                <td className="num">−{money(shared)}</td>
                <td className="num font-semibold text-danger">−{money(shared)}</td>
                <td className="num" />
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="glass overflow-x-auto">
        <h2 className="px-4 pt-4 font-display text-base font-semibold">By product</h2>
        {products.rows.length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-sm text-muted">No sales in this period.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Store</th>
                <th scope="col" className="num">Units</th>
                <th scope="col" className="num">Revenue</th>
                <th scope="col" className="num">Product costs</th>
                <th scope="col" className="num">Gross profit</th>
                <th scope="col" className="num">Margin</th>
              </tr>
            </thead>
            <tbody>
              {products.rows.map((r) => {
                const rev = Number(r.revenue);
                const cogs = Number(r.cogs);
                const s = store(String(r.store_id));
                return (
                  <tr key={String(r.k)}>
                    <td className="min-w-[200px] font-medium">
                      {String(r.title)}
                      {r.missing ? <span className="badge ml-2 bg-warn/12 text-warn">Cost missing</span> : null}
                    </td>
                    <td className="whitespace-nowrap">{s?.name}</td>
                    <td className="num">{Number(r.units).toLocaleString("en-US")}</td>
                    <td className="num">{money(rev)}</td>
                    <td className="num">{money(cogs)}</td>
                    <td className="num">{money(rev - cogs)}</td>
                    <td className="num">{pct(rev - cogs, rev)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="px-4 pb-3 text-xs text-faint">Product profit is before discounts, refunds, fees and expenses, which apply to whole orders.</p>
      </section>
    </>
  );
}
