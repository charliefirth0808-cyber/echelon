import Link from "next/link";
import { Wallet } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters } from "@/components/list/filters";
import { parseStoreFilter } from "@/lib/analytics";
import { requireUser } from "@/lib/auth/session";
import { formatYMD, localYMD } from "@/lib/dates";
import { categoryLabel, EXPENSE_CATEGORIES, financeSummary } from "@/lib/finance";
import { FIN_RANGES, finRange, money, storeScope } from "@/lib/lists";

export const metadata = { title: "Profit" };

type Search = { range?: string; store?: string; expense?: string };

const Src = ({ k }: { k: "synced" | "you" | "calc" }) => (
  <span
    className={`ml-2 rounded-full px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${
      k === "synced" ? "bg-brand/12 text-brand-soft" : k === "you" ? "bg-sky-400/12 text-sky-300" : "bg-white/6 text-faint"
    }`}
  >
    {k === "synced" ? "Synced" : k === "you" ? "You entered" : "Calculated"}
  </span>
);

function Line({ label, value, src, minus, strong, note }: { label: string; value: number; src: "synced" | "you" | "calc"; minus?: boolean; strong?: boolean; note?: string }) {
  return (
    <div className={`flex items-start justify-between gap-4 py-2 ${strong ? "border-t border-white/10 pt-3 font-semibold" : ""}`}>
      <div>
        <span className={strong ? "" : "text-muted"}>{label}</span>
        <Src k={src} />
        {note && <p className="text-xs text-faint">{note}</p>}
      </div>
      <span className={`tabular-nums ${strong && value < 0 ? "text-danger" : ""}`}>{minus && value ? `−${money(value)}` : money(value)}</span>
    </div>
  );
}

export default async function FinancesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  const range = finRange(sp.range, user.timezone);
  const filter = parseStoreFilter(sp.store);

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Profit" tab="/finances" />
        <EmptyState icon={Wallet} title="Nothing to add up yet" body="Connect a store to see revenue, fees, refunds, product costs and your expenses turn into real net profit." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }

  const f = await financeSummary(user.id, ids, filter, range);
  const margin = f.revenue ? (f.netProfit / f.revenue) * 100 : 0;
  const roas = f.adSpend ? f.revenue / f.adSpend : null;
  const qs = new URLSearchParams(Object.entries({ range: sp.range, store: sp.store }).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  const back = `/finances${qs ? `?${qs}` : ""}`;
  const today = formatYMD(localYMD(new Date(), user.timezone));
  const storeName = (id: string | null) => (id ? (stores.find((s) => s.id === id)?.name ?? "Store") : "All stores");
  const msg = { added: "Expense added.", deleted: "Expense deleted.", invalid: "Check the amount and date, then try again." }[sp.expense ?? ""];

  return (
    <>
      <PageHeader title="Profit" tab="/finances" subtitle={`${range.label} · synced figures come from your stores, expenses are the ones you enter`} />
      {msg && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${sp.expense === "invalid" ? "border-warn/30 bg-warn/10 text-warn" : "border-brand/30 bg-brand/10 text-brand-soft"}`}>
          {msg}
        </p>
      )}
      <ListFilters action="/finances" store={sp.store} stores={stores} selects={[{ name: "range", label: "Period", value: range.key, options: FIN_RANGES }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { k: "Revenue", v: money(f.revenue) },
          { k: "Net profit", v: money(f.netProfit), bad: f.netProfit < 0 },
          { k: "Net margin", v: f.revenue ? `${margin.toFixed(1)}%` : "—", bad: margin < 0 },
          { k: "Return on ad spend", v: roas === null ? "No ad spend entered" : `${roas.toFixed(2)}×` },
        ].map((t) => (
          <div key={t.k} className="glass p-4">
            <p className="text-xs text-muted">{t.k}</p>
            <p className={`mt-1 font-display text-2xl font-semibold tabular-nums ${t.bad ? "text-danger" : ""}`}>{t.v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className="glass p-5 text-sm">
          <h2 className="mb-2 font-display text-lg font-semibold">Profit &amp; loss</h2>
          <Line label="Gross sales" value={f.gross} src="synced" />
          <Line label="Discounts" value={f.discounts} src="synced" minus />
          <Line label="Shipping charged" value={f.shipping} src="synced" />
          <Line label="Revenue" value={f.revenue} src="calc" strong note="Excludes tax and cancelled orders" />
          <Line label="Refunds" value={f.refunds} src="synced" minus />
          <Line
            label="Platform fees"
            value={f.fees}
            src="synced"
            minus
            note={f.ordersWithoutFees ? `${f.ordersWithoutFees} orders didn't report fees (only Shopify Payments and eBay report them)` : undefined}
          />
          <Line
            label="Product costs"
            value={f.cogs}
            src={f.costCoverage < 1 ? "you" : "synced"}
            minus
            note={f.costCoverage < 1 ? `${Math.round((1 - f.costCoverage) * 100)}% of units sold have no cost yet, so profit is overstated` : undefined}
          />
          <Line label="Gross profit" value={f.grossProfit} src="calc" strong />
          {f.byCategory.map((c) => (
            <Line key={c.value} label={c.label} value={c.amount} src="you" minus />
          ))}
          {f.byCategory.length === 0 && <p className="py-2 text-faint">No expenses entered for this period.</p>}
          <Line label="Net profit" value={f.netProfit} src="calc" strong />
          {f.sharedExcluded > 0 && (
            <p className="mt-2 text-xs text-muted">
              {money(f.sharedExcluded)} of shared expenses aren&apos;t included because you&apos;re viewing a single store. Choose All stores to include them.
            </p>
          )}
          <p className="mt-3 text-xs text-faint">Tax collected ({money(f.tax)}) isn&apos;t counted as revenue.</p>
        </section>

        <section className="glass flex flex-col gap-3 p-5 text-sm">
          <h2 className="font-display text-lg font-semibold">Add an expense</h2>
          <p className="text-xs text-muted">
            Ad spend, apps, packaging, samples: anything your stores don&apos;t report. Spend you log in the{" "}
            <Link href="/keep-or-kill" className="underline">
              Ad Tracker
            </Link>{" "}
            is already counted here, so don&apos;t add it twice.
          </p>
          <form action="/api/expenses" method="post" className="grid grid-cols-2 gap-3">
            <input type="hidden" name="back" value={back} />
            <label className="flex flex-col gap-1 text-xs text-muted">
              Amount ($)
              <input name="amount" required inputMode="decimal" placeholder="120.00" className="input min-h-10" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Date
              <input name="spentOn" type="date" required defaultValue={today} className="input min-h-10" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Category
              <select name="category" defaultValue="ad_spend" className="input min-h-10">
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Store
              <select name="store" defaultValue="shared" className="input min-h-10">
                <option value="shared">All stores (shared)</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
              Paid to (optional)
              <input name="vendor" maxLength={80} placeholder="Meta Ads, TikTok Ads, Canva…" className="input min-h-10" />
            </label>
            <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
              Note (optional)
              <input name="note" maxLength={200} className="input min-h-10" />
            </label>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" name="repeat" value="monthly" className="size-4 accent-[var(--color-brand)]" /> Repeats every month (like a subscription)
            </label>
            <button className="btn btn-primary col-span-2">Add expense</button>
          </form>
        </section>
      </div>

      <section className="glass relative overflow-x-auto">
        <h2 className="px-4 pt-4 font-display text-base font-semibold">Expenses in this period</h2>
        {f.hits.length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-sm text-muted">None yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Category</th>
                <th scope="col">Paid to</th>
                <th scope="col">Store</th>
                <th scope="col" className="num">Amount</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {f.hits.map((h, i) => (
                <tr key={`${h.id}-${h.date}-${i}`}>
                  <td className="whitespace-nowrap text-muted">{h.date}</td>
                  <td>
                    {categoryLabel(h.category)}
                    {h.repeat === "monthly" && <span className="badge ml-2 bg-sky-400/12 text-sky-300">Monthly</span>}
                  </td>
                  <td className="max-w-[220px] truncate">
                    {h.vendor ?? <span className="text-faint">—</span>}
                    {h.note && <div className="truncate text-xs text-faint">{h.note}</div>}
                  </td>
                  <td className="whitespace-nowrap">{storeName(h.storeId)}</td>
                  <td className="num">{money(h.amount)}</td>
                  <td className="text-right">
                    {h.source === "ads" ? (
                      <Link href="/keep-or-kill" className="text-xs text-muted hover:underline">
                        From Ad Tracker
                      </Link>
                    ) : (
                      <form action={`/api/expenses/${h.id}/delete`} method="post">
                        <input type="hidden" name="back" value={back} />
                        <button className="text-xs text-danger hover:underline" aria-label={`Delete ${categoryLabel(h.category)} expense${h.repeat === "monthly" ? " (all months)" : ""}`}>
                          {h.repeat === "monthly" ? "Delete (all months)" : "Delete"}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
