import Link from "next/link";
import { sql, type SQL } from "drizzle-orm";
import { Users } from "lucide-react";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters, Pager } from "@/components/list/filters";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";
import { money, pageNum, PAGE_SIZE, shortDate, storeScope } from "@/lib/lists";

export const metadata = { title: "Customers" };

const SORTS = [
  { value: "spent", label: "Total spent" },
  { value: "orders", label: "Orders" },
  { value: "recent", label: "Most recent order" },
  { value: "name", label: "Name" },
];
const ORDER: Record<string, SQL> = {
  spent: sql`spent desc, last_order desc`,
  orders: sql`orders desc, spent desc`,
  recent: sql`last_order desc nulls last`,
  name: sql`c.name asc nulls last`,
};

type Search = { q?: string; store?: string; sort?: string; page?: string };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  const sort = SORTS.some((s) => s.value === sp.sort) ? sp.sort! : "spent";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = pageNum(sp.page);

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Customers" />
        <EmptyState icon={Users} title="No customers yet" body="Connect a store and the people who buy from you appear here, with what each has spent." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }

  let rows: Record<string, unknown>[] = [];
  let total = 0;
  let repeat = 0;
  if (ids.length) {
    const conds: SQL[] = [sql`c.user_id = ${user.id}`, sql`c.store_id in ${ids}`];
    if (q) {
      const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
      conds.push(sql`(c.name ilike ${like} or c.email ilike ${like})`);
    }
    const base = sql`
      from ${schema.customers} c
      left join lateral (
        select count(*) filter (where o.fulfillment_status <> 'cancelled') as orders,
               coalesce(sum(o.subtotal_cents - o.discount_cents + o.shipping_cents - o.refunded_cents) filter (where o.fulfillment_status <> 'cancelled'), 0) as spent,
               min(o.placed_at) as first_order, max(o.placed_at) as last_order
        from ${schema.orders} o where o.customer_id = c.id
      ) s on true
      where ${sql.join(conds, sql` and `)}`;
    const [list, agg] = await Promise.all([
      db.execute(sql`select c.id, c.name, c.email, c.store_id, s.orders, s.spent, s.first_order, s.last_order ${base}
        order by ${ORDER[sort]} limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`),
      db.execute(sql`select count(*) as n, count(*) filter (where s.orders > 1) as repeat ${base}`),
    ]);
    rows = list.rows;
    total = Number(agg.rows[0].n);
    repeat = Number(agg.rows[0].repeat);
  }
  const params = { q: q || undefined, store: sp.store, sort };
  const store = (id: string) => stores.find((s) => s.id === id);

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle={`${total.toLocaleString("en-US")} customers${total ? ` · ${Math.round((repeat / total) * 100)}% have ordered more than once` : ""}`}
      />
      <ListFilters
        action="/customers"
        q={q}
        qPlaceholder="Name or email"
        store={sp.store}
        stores={stores}
        selects={[{ name: "sort", label: "Sort by", value: sort, options: SORTS }]}
      />
      {rows.length === 0 ? (
        <p className="glass px-5 py-4 text-sm text-muted">No customers match these filters.</p>
      ) : (
        <div className="glass overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Customer</th>
                <th scope="col">Store</th>
                <th scope="col" className="num">Orders</th>
                <th scope="col" className="num">Total spent</th>
                <th scope="col">First order</th>
                <th scope="col">Last order</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const s = store(String(c.store_id));
                const plat = platformById(s?.platform ?? "");
                return (
                  <tr key={String(c.id)}>
                    <td className="min-w-[200px]">
                      <Link href={`/orders?customer=${c.id}&range=all`} className="font-medium hover:underline">
                        {(c.name as string | null) ?? "Unnamed customer"}
                      </Link>
                      {c.email ? <div className="text-xs text-faint">{String(c.email)}</div> : null}
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="mr-1.5 font-bold" style={{ color: plat?.tint }}>
                        {plat?.letter}
                      </span>
                      {s?.name}
                    </td>
                    <td className="num">{Number(c.orders)}</td>
                    <td className="num">{money(Number(c.spent))}</td>
                    <td className="whitespace-nowrap text-muted">{c.first_order ? shortDate(new Date(c.first_order as string), user.timezone) : "—"}</td>
                    <td className="whitespace-nowrap text-muted">{c.last_order ? shortDate(new Date(c.last_order as string), user.timezone) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">Total spent is revenue after refunds, excluding tax and cancelled orders. eBay shows buyers by username.</p>
      <Pager page={page} total={total} pageSize={PAGE_SIZE} base="/customers" params={params} />
    </>
  );
}
