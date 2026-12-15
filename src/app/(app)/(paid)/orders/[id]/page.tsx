import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";
import { dateTime, label, money, STATUS_TONE } from "@/lib/lists";

export const metadata = { title: "Order" };

function platformLink(platform: string, shop: string, externalId: string, isDemo: boolean) {
  if (isDemo) return null;
  if (platform === "shopify") {
    const num = externalId.split("/").pop();
    return { href: `https://${shop}/admin/orders/${num}`, label: "Open in Shopify" };
  }
  if (platform === "ebay") return { href: `https://www.ebay.com/mesh/ord/details?orderid=${encodeURIComponent(externalId)}`, label: "Open in eBay" };
  return null;
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [row] = await db
    .select({ o: schema.orders, s: { name: schema.stores.name, platform: schema.stores.platform, externalId: schema.stores.externalId, isDemo: schema.stores.isDemo }, c: schema.customers })
    .from(schema.orders)
    .innerJoin(schema.stores, eq(schema.stores.id, schema.orders.storeId))
    .leftJoin(schema.customers, eq(schema.customers.id, schema.orders.customerId))
    .where(and(eq(schema.orders.id, id), eq(schema.orders.userId, user.id)));
  if (!row) notFound();
  const { o, s, c } = row;
  const lines = await db.select().from(schema.orderLines).where(eq(schema.orderLines.orderId, o.id));
  const cur = o.currency;
  const cogs = lines.reduce((a, l) => a + (l.unitCostCents ?? 0) * l.quantity, 0);
  const missing = lines.some((l) => l.unitCostCents === null);
  const revenue = o.subtotalCents - o.discountCents + o.shippingCents;
  const fees = o.feesCents ?? 0;
  const cancelled = o.fulfillmentStatus === "cancelled";
  const profit = cancelled ? 0 : revenue - o.refundedCents - cogs - fees;
  const ext = platformLink(s.platform, s.externalId, o.externalId, s.isDemo);
  const p = platformById(s.platform);

  const Row = ({ k, v, strong, neg }: { k: string; v: string; strong?: boolean; neg?: boolean }) => (
    <div className={`flex justify-between gap-4 py-1.5 ${strong ? "border-t border-white/8 pt-2.5 font-semibold" : ""}`}>
      <span className={strong ? "" : "text-muted"}>{k}</span>
      <span className={`tabular-nums ${neg ? "text-danger" : ""}`}>{v}</span>
    </div>
  );

  return (
    <>
      <Link href="/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft size={15} aria-hidden="true" /> All orders
      </Link>
      <PageHeader
        title={`Order ${o.number}`}
        subtitle={`${dateTime(o.placedAt, user.timezone)} · ${s.name} (${p?.name ?? s.platform})${s.isDemo ? " · demo" : ""}`}
        actions={
          ext ? (
            <a href={ext.href} target="_blank" rel="noopener noreferrer" className="btn">
              {ext.label} <ExternalLink size={14} aria-hidden="true" />
            </a>
          ) : undefined
        }
      />
      <div className="flex flex-wrap gap-2">
        <span className={`badge ${STATUS_TONE[o.paymentStatus] ?? "bg-white/8 text-muted"}`}>{label(o.paymentStatus)}</span>
        <span className={`badge ${STATUS_TONE[o.fulfillmentStatus] ?? "bg-white/8 text-muted"}`}>{label(o.fulfillmentStatus)}</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="glass overflow-x-auto">
          <h2 className="px-4 pt-4 font-display text-base font-semibold">Items</h2>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col" className="num">Qty</th>
                <th scope="col" className="num">Price</th>
                <th scope="col" className="num">Unit cost</th>
                <th scope="col" className="num">Line total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <td>
                    <div className="font-medium">{l.title}</div>
                    {l.sku && <div className="text-xs text-faint">SKU {l.sku}</div>}
                  </td>
                  <td className="num">{l.quantity}</td>
                  <td className="num">{money(l.unitPriceCents, cur)}</td>
                  <td className="num">{l.unitCostCents === null ? <span className="text-warn">Not set</span> : money(l.unitCostCents, cur)}</td>
                  <td className="num">{money(l.unitPriceCents * l.quantity, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <div className="flex flex-col gap-4">
          <section className="glass p-4 text-sm">
            <h2 className="mb-2 font-display text-base font-semibold">Money</h2>
            <Row k="Subtotal" v={money(o.subtotalCents, cur)} />
            {o.discountCents > 0 && <Row k="Discounts" v={`−${money(o.discountCents, cur)}`} />}
            <Row k="Shipping charged" v={money(o.shippingCents, cur)} />
            <Row k="Tax" v={money(o.taxCents, cur)} />
            <Row k="Order total" v={money(o.totalCents, cur)} strong />
            <div className="mt-3" />
            <Row k="Revenue (excl. tax)" v={money(revenue, cur)} />
            {o.refundedCents > 0 && <Row k="Refunded" v={`−${money(o.refundedCents, cur)}`} neg />}
            <Row k="Product costs" v={`−${money(cogs, cur)}${missing ? "*" : ""}`} />
            <Row k="Platform fees" v={o.feesCents === null ? "Not reported" : `−${money(fees, cur)}`} />
            <Row k="Est. profit" v={cancelled ? "Cancelled" : money(profit, cur)} strong neg={profit < 0} />
            {missing && (
              <p className="mt-2 text-xs text-muted">
                * Some items have no cost yet. Add them in{" "}
                <Link href="/products" className="text-brand-soft hover:underline">
                  Products
                </Link>
                .
              </p>
            )}
          </section>
          <section className="glass p-4 text-sm">
            <h2 className="mb-2 font-display text-base font-semibold">Customer</h2>
            {c ? (
              <>
                <p className="font-medium">{c.name ?? "Unnamed customer"}</p>
                {c.email && <p className="text-muted">{c.email}</p>}
                <Link href={`/orders?customer=${c.id}&range=all`} className="mt-2 inline-block text-brand-soft hover:underline">
                  All orders from this customer
                </Link>
              </>
            ) : (
              <p className="text-muted">No customer details for this order.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
