import { Boxes } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters, Pager } from "@/components/list/filters";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";
import { pageNum, PAGE_SIZE, storeScope } from "@/lib/lists";
import { listProducts } from "@/lib/products-query";

export const metadata = { title: "Stock" };

type Search = { store?: string; stock?: string; low?: string; page?: string; q?: string };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  const stock = sp.stock === "low" || sp.stock === "out" ? sp.stock : "all";
  const lowAt = Math.max(0, Math.min(10_000, Number.parseInt(sp.low ?? "5", 10) || 5));
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = pageNum(sp.page);

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Stock" tab="/inventory" />
        <EmptyState icon={Boxes} title="No stock to show yet" body="Connect a store and Echelon tracks stock levels and warns you before best sellers run out." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }

  const [res, low, out] = await Promise.all([
    listProducts({ userId: user.id, storeIds: ids, from: null, to: null, q, sort: "days_left", stock: stock === "all" ? "low" : stock, lowAt }, page, PAGE_SIZE).then(
      (r) => (stock === "all" ? null : r),
    ),
    listProducts({ userId: user.id, storeIds: ids, from: null, to: null, q, sort: "days_left", stock: "low", lowAt }, 1, 1),
    listProducts({ userId: user.id, storeIds: ids, from: null, to: null, q, sort: "days_left", stock: "out", lowAt }, 1, 1),
  ]);
  const all = stock === "all" ? await listProducts({ userId: user.id, storeIds: ids, from: null, to: null, q, sort: "days_left", stock: "all", lowAt }, page, PAGE_SIZE) : null;
  const list = (res ?? all)!;
  const params = { store: sp.store, stock: stock !== "all" ? stock : undefined, low: lowAt !== 5 ? String(lowAt) : undefined, q: q || undefined };
  const store = (id: string) => stores.find((s) => s.id === id);
  const hasEbay = stores.some((s) => s.platform === "ebay" && !s.isDemo);

  return (
    <>
      <PageHeader title="Stock" tab="/inventory" subtitle={`${out.total} out of stock · ${low.total} running low`} />
      <ListFilters
        action="/inventory"
        q={q}
        qPlaceholder="Product name or SKU"
        store={sp.store}
        stores={stores}
        selects={[
          { name: "stock", label: "Show", value: stock, options: [{ value: "all", label: "All tracked products" }, { value: "low", label: "Running low" }, { value: "out", label: "Out of stock" }] },
          { name: "low", label: "Low at or below", value: String(lowAt), options: [2, 5, 10, 20, 50].map((n) => ({ value: String(n), label: `${n} units` })) },
        ]}
      />
      {list.rows.length === 0 ? (
        <p className="glass px-5 py-4 text-sm text-muted">{stock === "all" ? "No products with tracked stock yet." : "Nothing here. Your stock looks healthy."}</p>
      ) : (
        <div className="glass overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Store</th>
                <th scope="col" className="num">In stock</th>
                <th scope="col" className="num">Sold, last 30 days</th>
                <th scope="col" className="num">Days left</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((p) => {
                const s = store(p.storeId);
                const plat = platformById(s?.platform ?? "");
                const inv = p.inventory;
                const isOut = inv !== null && inv <= 0;
                const isLow = !isOut && inv !== null && (inv <= lowAt || (p.daysLeft !== null && p.daysLeft < 14));
                return (
                  <tr key={p.id}>
                    <td className="min-w-[220px]">
                      <div className="font-medium">{p.title}</div>
                      <div className="text-xs text-faint">{p.sku ? `SKU ${p.sku}` : "No SKU"}</div>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="mr-1.5 font-bold" style={{ color: plat?.tint }}>
                        {plat?.letter}
                      </span>
                      {s?.name}
                    </td>
                    <td className="num">{inv === null ? "Not tracked" : inv.toLocaleString("en-US")}</td>
                    <td className="num">{p.units30.toLocaleString("en-US")}</td>
                    <td className="num">{isOut ? "0" : p.daysLeft === null ? "—" : Math.floor(p.daysLeft).toLocaleString("en-US")}</td>
                    <td>
                      {inv === null ? (
                        <span className="badge bg-white/8 text-muted">Not tracked</span>
                      ) : isOut ? (
                        <span className="badge bg-danger/12 text-danger">Out of stock</span>
                      ) : isLow ? (
                        <span className="badge bg-warn/12 text-warn">Running low</span>
                      ) : (
                        <span className="badge bg-brand/14 text-brand-soft">In stock</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">
        Days left = stock ÷ average daily sales over the last 30 days. Running low means at or below your threshold, or under 14 days left.
        {hasEbay && " eBay stock levels aren't synced yet; eBay listings show as not tracked."}
      </p>
      <Pager page={page} total={list.total} pageSize={PAGE_SIZE} base="/inventory" params={params} />
    </>
  );
}
