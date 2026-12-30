import { PackageSearch } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters } from "@/components/list/filters";
import { requireUser } from "@/lib/auth/session";
import { cashForecast } from "@/lib/insights/cash";
import { plannerSettings, productStats, restockRows } from "@/lib/insights/stats";
import { money, shortDate, storeScope } from "@/lib/lists";
import { CashChart } from "./cash-chart";
import { saveCash, savePlan } from "./actions";

export const metadata = { title: "Stock" };

const STATUS = {
  now: { label: "Reorder now", tone: "bg-danger/12 text-danger" },
  soon: { label: "Reorder this week", tone: "bg-warn/12 text-warn" },
  ok: { label: "OK", tone: "bg-brand/14 text-brand-soft" },
  no_sales: { label: "No recent sales", tone: "bg-white/8 text-muted" },
} as const;

export default async function RestockPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  if (!stores.length) {
    return (
      <>
        <PageHeader title="Stock" tab="/restock" />
        <EmptyState icon={PackageSearch} title="Nothing to plan yet" body="Connect a store to see when to reorder each product and how much cash you'll have over the next 30 days." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }
  const stats = await productStats(user.id, ids);
  const rows = await restockRows(user.id, stats);
  const settings = await plannerSettings(user.id);
  const f = await cashForecast(user.id, ids, stats, rows, settings.cashOnHandCents, user.timezone);
  const urgent = rows.filter((r) => r.status === "now");
  const soon = rows.filter((r) => r.status === "soon");

  return (
    <>
      <PageHeader title="Stock" tab="/restock" subtitle="When to reorder, how much, and whether your cash covers it over the next 30 days." />
      <ListFilters action="/restock" store={sp.store} stores={stores} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Reorder now</span>
          <span className={`font-display text-3xl font-semibold ${urgent.length ? "text-danger" : ""}`}>{urgent.length}</span>
        </div>
        <div className="glass flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Reorder this week</span>
          <span className="font-display text-3xl font-semibold">{soon.length}</span>
        </div>
        <div className="glass flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Cash in 30 days</span>
          <span className={`font-display text-3xl font-semibold ${f.endCash < 0 ? "text-danger" : ""}`}>{money(f.endCash)}</span>
        </div>
        <div className="glass flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Lowest point</span>
          <span className={`font-display text-3xl font-semibold ${f.lowest.cash < 0 ? "text-danger" : ""}`}>{money(f.lowest.cash)}</span>
          <span className="text-xs text-faint">{f.lowest.key}</span>
        </div>
      </div>

      <section className="glass flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Cash forecast, next 30 days</h2>
            <p className="text-sm text-muted">
              About {money(Math.round(f.inPerDay))}/day in from sales and {money(Math.round(f.outPerDay))}/day out to suppliers, plus {money(f.reorderTotal)} in reorders and {money(f.expenseTotal)} in expenses.
            </p>
          </div>
          <form action={saveCash} className="flex items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted">
              Cash you have today ($)
              <input name="cash" inputMode="decimal" defaultValue={(settings.cashOnHandCents / 100).toFixed(0)} className="input min-h-10 w-[150px]" />
            </label>
            <button className="btn min-h-10">Update</button>
          </form>
        </div>
        {f.goesNegative && (
          <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            <b>Cash runs out around {f.goesNegative.label}.</b> Delay a reorder, order a smaller quantity, or cut an expense before then.
          </p>
        )}
        {!settings.saved && <p className="text-sm text-muted">Enter the cash you have today so the forecast starts from your real balance.</p>}
        <CashChart points={f.points} />
      </section>

      {rows.length === 0 ? (
        <p className="glass px-5 py-4 text-sm text-muted">
          None of your products have stock tracking, so there&apos;s nothing to reorder. If you dropship, supplier costs are already counted in the forecast above as you sell.
        </p>
      ) : (
        <div className="glass overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">In stock</th>
                <th scope="col" className="num">Sells per day</th>
                <th scope="col" className="num">Days left</th>
                <th scope="col">Reorder by</th>
                <th scope="col" className="num">Order</th>
                <th scope="col" className="num">Cost</th>
                <th scope="col">Supplier lead time · stock to cover</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="min-w-[200px] font-medium">{r.title}</td>
                  <td>
                    <span className={`badge ${STATUS[r.status].tone}`}>{STATUS[r.status].label}</span>
                  </td>
                  <td className="num">{(r.inventory ?? 0).toLocaleString("en-US")}</td>
                  <td className="num">{r.perDay ? r.perDay.toFixed(1) : "—"}</td>
                  <td className="num">{r.daysLeft == null ? "—" : Math.floor(r.daysLeft)}</td>
                  <td className="whitespace-nowrap">{r.reorderBy ? (r.status === "now" ? "Today" : shortDate(r.reorderBy, user.timezone)) : "—"}</td>
                  <td className="num">{r.suggestQty ? `${r.suggestQty.toLocaleString("en-US")} units` : "—"}</td>
                  <td className="num">{r.suggestCost == null ? (r.suggestQty ? "Add cost" : "—") : money(r.suggestCost)}</td>
                  <td>
                    <form action={savePlan} className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted">
                      <input type="hidden" name="productId" value={r.id} />
                      <input name="lead" type="number" min={1} max={120} defaultValue={r.leadTimeDays} aria-label={`Supplier lead time in days for ${r.title}`} className="input min-h-8 w-16 px-2 py-1" />
                      <span>days ·</span>
                      <input name="cover" type="number" min={7} max={180} defaultValue={r.coverDays} aria-label={`Days of stock to cover for ${r.title}`} className="input min-h-8 w-16 px-2 py-1" />
                      days
                      <button className="btn min-h-8 px-2.5 text-xs">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">
        Reorder by = the day stock left equals your supplier&apos;s lead time. Order size covers the lead time plus the days of stock you choose, minus what you have. The forecast assumes the last 30 days of sales repeat.
      </p>
    </>
  );
}
