import Link from "next/link";
import { Package } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters, Pager, RANGE_OPTIONS } from "@/components/list/filters";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";
import { label, listRange, money, pageNum, PAGE_SIZE, storeScope } from "@/lib/lists";
import { listProducts, PRODUCT_SORTS } from "@/lib/products-query";
import { productStats, VERDICT_META } from "@/lib/insights/stats";

export const metadata = { title: "Products" };

type Search = { q?: string; store?: string; sort?: string; range?: string; cost?: string; page?: string };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  const { key: rangeKey, range } = listRange(sp.range, user.timezone, "30d");
  const sort = PRODUCT_SORTS.some((s) => s.value === sp.sort) ? sp.sort! : "revenue";
  const cost = sp.cost === "missing" ? "missing" : "all";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = pageNum(sp.page);

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Products" tab="/products" />
        <EmptyState icon={Package} title="No products yet" body="Connect a store and its products appear here with what each one sells and earns." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }

  // The same 30-day verdicts the Scorecard tab shows.
  const verdicts = new Map((await productStats(user.id, ids)).map((s) => [s.id, s]));
  const res = await listProducts({ userId: user.id, storeIds: ids, from: range?.start ?? null, to: range?.end ?? null, q, sort, cost }, page, PAGE_SIZE);
  const params = { q: q || undefined, store: sp.store, sort, range: rangeKey, cost: cost === "missing" ? cost : undefined };
  const backQs = new URLSearchParams(Object.entries({ ...params, page: page > 1 ? String(page) : undefined }).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  const back = `/products${backQs ? `?${backQs}` : ""}`;
  const store = (id: string) => stores.find((s) => s.id === id);

  return (
    <>
      <PageHeader title="Products" tab="/products" subtitle={`${res.total.toLocaleString("en-US")} products · sales for ${RANGE_OPTIONS.find((r) => r.value === rangeKey)?.label.toLowerCase() ?? "the last 30 days"}`} />
      {sp.cost === "saved" && <p role="status" className="rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-brand-soft">Cost saved. Profit figures now use it.</p>}
      {sp.cost === "bad" && <p role="status" className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">Enter a cost like 4.50.</p>}
      {res.missingCost > 0 && cost !== "missing" && (
        <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">
          {res.missingCost} {res.missingCost === 1 ? "product has" : "products have"} no cost, so profit is overstated.{" "}
          <Link href={`/products?cost=missing${sp.store ? `&store=${encodeURIComponent(sp.store)}` : ""}`} className="font-semibold underline">
            Add costs
          </Link>
        </p>
      )}
      <ListFilters
        action="/products"
        q={q}
        qPlaceholder="Product name or SKU"
        store={sp.store}
        stores={stores}
        selects={[
          { name: "sort", label: "Sort by", value: sort, options: PRODUCT_SORTS },
          { name: "range", label: "Sales in", value: rangeKey, options: RANGE_OPTIONS },
          { name: "cost", label: "Cost", value: cost, options: [{ value: "all", label: "All products" }, { value: "missing", label: "Missing a cost" }] },
        ]}
      />
      {res.rows.length === 0 ? (
        <p className="glass px-5 py-4 text-sm text-muted">No products match these filters.</p>
      ) : (
        <div className="glass overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Store</th>
                <th scope="col">Verdict</th>
                <th scope="col" className="num">Price</th>
                <th scope="col">Unit cost</th>
                <th scope="col" className="num">Margin</th>
                <th scope="col" className="num">Units sold</th>
                <th scope="col" className="num">Revenue</th>
                <th scope="col" className="num">Stock</th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map((p) => {
                const s = store(p.storeId);
                const plat = platformById(s?.platform ?? "");
                const v = verdicts.get(p.id);
                return (
                  <tr key={p.id}>
                    <td className="min-w-[220px]">
                      <div className="flex items-center gap-3">
                        {p.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.imageUrl} alt="" width={36} height={36} className="size-9 shrink-0 rounded-lg object-cover" loading="lazy" />
                        ) : (
                          <span className="size-9 shrink-0 rounded-lg bg-white/6" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          {p.listingUrl ? (
                            <a href={p.listingUrl} target="_blank" rel="noopener noreferrer" className="block truncate font-medium hover:underline">
                              {p.title}
                            </a>
                          ) : (
                            <span className="block truncate font-medium">{p.title}</span>
                          )}
                          <span className="text-xs text-faint">
                            {p.sku ? `SKU ${p.sku}` : "No SKU"}
                            {p.status !== "active" && ` · ${label(p.status)}`}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="mr-1.5 font-bold" style={{ color: plat?.tint }}>
                        {plat?.letter}
                      </span>
                      {s?.name}
                    </td>
                    <td>
                      {v ? (
                        <Link href={`/scorecard?v=${v.verdict}`} title={v.reasons.join(" · ")} className={`badge border ${VERDICT_META[v.verdict].tone}`}>
                          {VERDICT_META[v.verdict].label}
                        </Link>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                    <td className="num">{money(p.price)}</td>
                    <td>
                      <form action={`/api/products/${p.id}/cost`} method="post" className="flex items-center gap-1.5">
                        <input type="hidden" name="back" value={back} />
                        <input type="hidden" name="backfill" value="on" />
                        <label className="sr-only" htmlFor={`cost-${p.id}`}>
                          Unit cost for {p.title}
                        </label>
                        <input
                          id={`cost-${p.id}`}
                          name="cost"
                          inputMode="decimal"
                          defaultValue={p.cost === null ? "" : (p.cost / 100).toFixed(2)}
                          placeholder="Add cost"
                          className={`input min-h-8 w-[92px] px-2 text-sm ${p.cost === null ? "border-warn/40" : ""}`}
                        />
                        <button className="btn min-h-8 px-2.5 text-xs">Save</button>
                      </form>
                    </td>
                    <td className={`num ${p.margin !== null && p.margin < 0 ? "text-danger" : ""}`}>{p.margin === null ? "—" : `${Math.round(p.margin * 100)}%`}</td>
                    <td className="num">{p.units.toLocaleString("en-US")}</td>
                    <td className="num">{money(p.revenue)}</td>
                    <td className={`num ${p.inventory !== null && p.inventory <= 0 ? "text-danger" : ""}`}>{p.inventory === null ? "—" : p.inventory.toLocaleString("en-US")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">The verdict judges each product on its last 30 days. Click one for the reasons on the Scorecard tab. Costs from Shopify sync automatically. A cost you enter is also filled into past orders of that product that had none, so profit updates.</p>
      <Pager page={page} total={res.total} pageSize={PAGE_SIZE} base="/products" params={params} />
    </>
  );
}
