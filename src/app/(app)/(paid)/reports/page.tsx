import { Download, FileSpreadsheet } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters } from "@/components/list/filters";
import { requireUser } from "@/lib/auth/session";
import { FIN_RANGES, finRange, storeScope } from "@/lib/lists";

export const metadata = { title: "Reports" };

const REPORTS = [
  { kind: "pnl", title: "Profit & loss", body: "Revenue, refunds, fees, product costs, your expenses and net profit for the period." },
  { kind: "orders", title: "Orders", body: "Every order with store, customer, totals, statuses and estimated profit." },
  { kind: "stores", title: "Store performance", body: "Orders, revenue, refunds and profit for each store side by side." },
  { kind: "products", title: "Products", body: "Units sold, revenue, price, cost and stock for every product." },
  { kind: "customers", title: "Customers", body: "Everyone who has bought, with orders and total spent (all time)." },
  { kind: "expenses", title: "Expenses", body: "The expenses you entered, including each month of repeating ones." },
];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string; store?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores } = await storeScope(user.id, sp.store);
  const range = finRange(sp.range, user.timezone);
  if (!stores.length) {
    return (
      <>
        <PageHeader title="Reports" />
        <EmptyState icon={FileSpreadsheet} title="No data to export yet" body="Connect a store and download your orders, products, customers, expenses and profit as spreadsheets." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }
  const qs = (kind: string) => {
    const p = new URLSearchParams(Object.entries({ range: range.key, store: sp.store }).filter((e): e is [string, string] => Boolean(e[1])));
    if (kind === "orders") return `/api/export/orders?${p.toString()}`;
    p.set("kind", kind);
    return `/api/export/report?${p.toString()}`;
  };
  return (
    <>
      <PageHeader title="Reports" subtitle={`${range.label} · CSV files open in Excel, Google Sheets and Numbers`} />
      <ListFilters action="/reports" store={sp.store} stores={stores} selects={[{ name: "range", label: "Period", value: range.key, options: FIN_RANGES }]} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3.5">
        {REPORTS.map((r) => (
          <div key={r.kind} className="glass flex flex-col gap-3 p-5">
            <h2 className="font-display text-base font-semibold">{r.title}</h2>
            <p className="flex-1 text-sm text-muted">{r.body}</p>
            <a href={qs(r.kind)} className="btn self-start">
              <Download size={15} aria-hidden="true" /> Download CSV
            </a>
          </div>
        ))}
      </div>
    </>
  );
}
