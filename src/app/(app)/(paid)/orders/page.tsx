import Link from "next/link";
import { Download, ShoppingBag } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters, Pager, RANGE_OPTIONS } from "@/components/list/filters";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";
import { label, listRange, money, pageNum, PAGE_SIZE, shortDate, STATUS_TONE, storeScope } from "@/lib/lists";
import { listOrders, ORDER_STATUS_OPTIONS } from "@/lib/orders-query";

export const metadata = { title: "Orders" };

type Search = { q?: string; store?: string; status?: string; range?: string; page?: string; customer?: string };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  const { key: rangeKey, range } = listRange(sp.range, user.timezone, "30d");
  const status = ORDER_STATUS_OPTIONS.some((o) => o.value === sp.status) ? sp.status! : "all";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = pageNum(sp.page);
  const customerId = sp.customer && /^[0-9a-f-]{36}$/.test(sp.customer) ? sp.customer : undefined;

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Orders" tab="/orders" />
        <EmptyState icon={ShoppingBag} title="No orders yet" body="Connect a store and its orders appear here, from every store in one list." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }

  const res = await listOrders({ userId: user.id, storeIds: ids, from: range?.start ?? null, to: range?.end ?? null, status, q, customerId }, page, PAGE_SIZE);
  const params = { q: q || undefined, store: sp.store, status: status !== "all" ? status : undefined, range: rangeKey, customer: customerId };
  const exportQs = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  const storeName = (id: string) => stores.find((s) => s.id === id);

  return (
    <>
      <PageHeader
        title="Orders"
        tab="/orders"
        subtitle={`${res.total.toLocaleString("en-US")} orders · ${money(res.revenue)} revenue${customerId ? " · one customer" : ""}`}
        actions={
          <a href={`/api/export/orders?${exportQs}`} className="btn">
            <Download size={16} aria-hidden="true" /> Export CSV
          </a>
        }
      />
      <ListFilters
        action="/orders"
        q={q}
        qPlaceholder="Order number, customer name or email"
        store={sp.store}
        stores={stores}
        hidden={{ customer: customerId }}
        selects={[
          { name: "status", label: "Status", value: status, options: ORDER_STATUS_OPTIONS },
          { name: "range", label: "Date", value: rangeKey, options: RANGE_OPTIONS },
        ]}
      />
      {res.rows.length === 0 ? (
        <p className="glass px-5 py-4 text-sm text-muted">No orders match these filters.</p>
      ) : (
        <div className="glass overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Order</th>
                <th scope="col">Store</th>
                <th scope="col">Customer</th>
                <th scope="col" className="num">Items</th>
                <th scope="col" className="num">Total</th>
                <th scope="col">Payment</th>
                <th scope="col">Fulfillment</th>
                <th scope="col" className="num">Est. profit</th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map((o) => {
                const s = storeName(o.storeId);
                return (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap text-muted">{shortDate(o.placedAt, user.timezone)}</td>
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
                    <td className="num">{o.items}</td>
                    <td className="num">{money(o.total, o.currency)}</td>
                    <td>
                      <span className={`badge ${STATUS_TONE[o.payment] ?? "bg-white/8 text-muted"}`}>{label(o.payment)}</span>
                    </td>
                    <td>
                      <span className={`badge ${STATUS_TONE[o.fulfillment] ?? "bg-white/8 text-muted"}`}>{label(o.fulfillment)}</span>
                    </td>
                    <td className={`num ${o.profit < 0 ? "text-danger" : ""}`} title={o.missingCost ? "Some items have no cost yet, so profit is overstated" : undefined}>
                      {o.fulfillment === "cancelled" ? "—" : money(o.profit, o.currency)}
                      {o.missingCost && o.fulfillment !== "cancelled" && <span className="ml-1 text-warn">*</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {res.rows.some((o) => o.missingCost) && (
        <p className="text-xs text-muted">
          <span className="text-warn">*</span> Some items in this order have no product cost yet, so profit is overstated. Add costs in{" "}
          <Link href="/products" className="text-brand-soft hover:underline">
            Products
          </Link>
          .
        </p>
      )}
      <Pager page={page} total={res.total} pageSize={PAGE_SIZE} base="/orders" params={params} />
    </>
  );
}
