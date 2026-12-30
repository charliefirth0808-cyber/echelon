import Link from "next/link";
import { Truck } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters } from "@/components/list/filters";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";
import { DEFAULT_LATE_DAYS, LATE_DAY_OPTIONS, lateOrders } from "@/lib/fulfillment";
import { label, money, shortDate, STATUS_TONE, storeScope } from "@/lib/lists";

export const metadata = { title: "Orders" };

export default async function FulfillmentPage({ searchParams }: { searchParams: Promise<{ store?: string; days?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  if (!stores.length) {
    return (
      <>
        <PageHeader title="Orders" tab="/fulfillment" />
        <EmptyState icon={Truck} title="No orders to watch yet" body="Connect a store and any paid order that sits unshipped for too long shows up here." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }
  const days = LATE_DAY_OPTIONS.includes(Number(sp.days)) ? Number(sp.days) : DEFAULT_LATE_DAYS;
  const res = await lateOrders(user.id, ids, days);
  const oldest = res.rows[0]?.waiting ?? 0;
  const store = (id: string) => stores.find((s) => s.id === id);

  return (
    <>
      <PageHeader title="Orders" tab="/fulfillment" subtitle="Paid orders that still haven't shipped. The longer they wait, the more refunds and chargebacks follow." />
      <ListFilters
        action="/fulfillment"
        store={sp.store}
        stores={stores}
        selects={[{ name: "days", label: "Waiting at least", value: String(days), options: LATE_DAY_OPTIONS.map((d) => ({ value: String(d), label: `${d} day${d === 1 ? "" : "s"}` })) }]}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { k: "Orders waiting", v: res.total.toLocaleString("en-US"), bad: res.total > 0 },
          { k: "Longest wait", v: res.total ? `${oldest} day${oldest === 1 ? "" : "s"}` : "—", bad: oldest >= 7 },
          { k: "Money at stake", v: money(res.value) },
        ].map((c) => (
          <div key={c.k} className="glass flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{c.k}</span>
            <span className={`font-display text-3xl font-semibold tabular-nums ${c.bad ? "text-warn" : ""}`}>{c.v}</span>
          </div>
        ))}
      </div>
      {res.rows.length === 0 ? (
        <p className="glass px-5 py-4 text-sm text-muted">
          Nothing paid has been waiting {days} day{days === 1 ? "" : "s"} or more. You&apos;re caught up.
        </p>
      ) : (
        <div className="glass overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Store</th>
                <th scope="col">Customer</th>
                <th scope="col">Placed</th>
                <th scope="col" className="num">Waiting</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map((o) => {
                const s = store(o.storeId);
                return (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/orders/${o.id}`} className="font-semibold text-brand-soft hover:underline">
                        {o.number}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="mr-1.5 font-bold" style={{ color: platformById(s?.platform ?? "")?.tint }}>
                        {platformById(s?.platform ?? "")?.letter}
                      </span>
                      {s?.name ?? "Store"}
                    </td>
                    <td className="max-w-[200px] truncate">{o.customer ?? <span className="text-faint">—</span>}</td>
                    <td className="whitespace-nowrap text-muted">{shortDate(o.placedAt, user.timezone)}</td>
                    <td className={`num font-semibold ${o.waiting >= 7 ? "text-danger" : "text-warn"}`}>
                      {o.waiting} day{o.waiting === 1 ? "" : "s"}
                    </td>
                    <td>
                      <span className={`badge ${STATUS_TONE[o.fulfillment] ?? "bg-white/8 text-muted"}`}>{label(o.fulfillment)}</span>
                    </td>
                    <td className="num">{money(o.total, o.currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {res.total > res.rows.length && <p className="text-xs text-muted">Showing the {res.rows.length} that have waited longest.</p>}
      <p className="text-xs text-muted">Orders are marked shipped in your store, and the change shows here after its next sync. Turn on the Discord alert for these in Settings.</p>
    </>
  );
}
