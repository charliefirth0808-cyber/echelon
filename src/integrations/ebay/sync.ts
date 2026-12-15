import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { EBAY_API, EbayReauthRequired, getEbayToken } from "./auth";

const INITIAL_DAYS = 90;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const excluded = (col: string) => sql.raw(`excluded.${col}`);

type Amount = { value: string; currency: string } | undefined;
const cents = (a: Amount) => (a?.value ? Math.round(Math.abs(Number.parseFloat(a.value)) * 100) : 0);

export interface EbayOrder {
  orderId: string;
  creationDate: string;
  lastModifiedDate: string;
  orderFulfillmentStatus: string;
  orderPaymentStatus: string;
  cancelStatus?: { cancelState?: string };
  buyer?: { username?: string };
  pricingSummary?: { priceSubtotal?: Amount; priceDiscount?: Amount; deliveryCost?: Amount; tax?: Amount; total?: Amount };
  paymentSummary?: { refunds?: { amount?: Amount }[] };
  totalMarketplaceFee?: Amount;
  lineItems: { lineItemId: string; legacyItemId?: string; sku?: string; title: string; quantity: number; lineItemCost?: Amount }[];
}

async function ebayGet<T>(storeId: string, path: string): Promise<T> {
  let forced = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    const token = await getEbayToken(storeId, forced);
    const res = await fetch(`${EBAY_API}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (res.status === 401 && !forced) {
      forced = true;
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new EbayReauthRequired("eBay asked to reconnect this account");
    if (res.status === 429 || res.status >= 500) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    if (!res.ok) throw new Error(`eBay returned ${res.status}`);
    return (await res.json()) as T;
  }
  throw new Error("eBay is busy right now. Try again in a minute.");
}

export async function ebayIdentity(storeId: string) {
  // The identity API lives on apiz.ebay.com.
  const token = await getEbayToken(storeId);
  const res = await fetch("https://apiz.ebay.com/commerce/identity/v1/user/", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`eBay identity returned ${res.status}`);
  return (await res.json()) as { userId: string; username: string };
}

const payment = (o: EbayOrder) =>
  ({ PAID: "paid", FULLY_REFUNDED: "refunded", PARTIALLY_REFUNDED: "partially_refunded", PENDING: "pending", FAILED: "voided" })[
    o.orderPaymentStatus
  ] ?? o.orderPaymentStatus.toLowerCase();

const fulfillment = (o: EbayOrder) =>
  o.cancelStatus?.cancelState === "CANCELED"
    ? "cancelled"
    : o.orderFulfillmentStatus === "FULFILLED"
      ? "fulfilled"
      : o.orderFulfillmentStatus === "IN_PROGRESS"
        ? "partially_fulfilled"
        : "unfulfilled";

export async function upsertEbayOrders(store: { id: string; userId: string }, orders: EbayOrder[]) {
  if (!orders.length) return;
  // eBay listings become products, so line items and best-sellers link up.
  const listings = new Map<string, { title: string; sku: string | null; price: number }>();
  for (const o of orders)
    for (const l of o.lineItems)
      if (l.legacyItemId) listings.set(l.legacyItemId, { title: l.title, sku: l.sku || null, price: Math.round(cents(l.lineItemCost) / Math.max(1, l.quantity)) });
  const prodMap = new Map<string, string>();
  const prodCost = new Map<string, number | null>();
  if (listings.size) {
    const rows = await db
      .insert(schema.products)
      .values(
        [...listings].map(([id, l]) => ({
          userId: store.userId,
          storeId: store.id,
          externalId: id,
          title: l.title,
          sku: l.sku,
          priceCents: l.price,
          listingUrl: `https://www.ebay.com/itm/${id}`,
        })),
      )
      .onConflictDoUpdate({
        target: [schema.products.storeId, schema.products.externalId],
        set: { title: excluded("title"), priceCents: excluded("price_cents"), updatedAt: new Date() },
      })
      .returning({ id: schema.products.id, externalId: schema.products.externalId, cost: schema.products.costCents });
    rows.forEach((r) => {
      prodMap.set(r.externalId, r.id);
      prodCost.set(r.externalId, r.cost);
    });
  }

  const buyers = [...new Set(orders.map((o) => o.buyer?.username).filter(Boolean) as string[])];
  const custMap = new Map<string, string>();
  if (buyers.length) {
    const rows = await db
      .insert(schema.customers)
      .values(buyers.map((u) => ({ userId: store.userId, storeId: store.id, externalId: u, name: u })))
      .onConflictDoUpdate({ target: [schema.customers.storeId, schema.customers.externalId], set: { name: excluded("name") } })
      .returning({ id: schema.customers.id, externalId: schema.customers.externalId });
    rows.forEach((r) => custMap.set(r.externalId, r.id));
  }

  for (const o of orders) {
    const p = o.pricingSummary ?? {};
    const refunded = (o.paymentSummary?.refunds ?? []).reduce((a, r) => a + cents(r.amount), 0);
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(schema.orders)
        .values({
          userId: store.userId,
          storeId: store.id,
          externalId: o.orderId,
          number: o.orderId,
          placedAt: new Date(o.creationDate),
          currency: p.total?.currency ?? "USD",
          subtotalCents: cents(p.priceSubtotal),
          discountCents: cents(p.priceDiscount),
          shippingCents: cents(p.deliveryCost),
          taxCents: cents(p.tax),
          totalCents: cents(p.total),
          refundedCents: refunded,
          feesCents: o.totalMarketplaceFee ? cents(o.totalMarketplaceFee) : null,
          paymentStatus: payment(o),
          fulfillmentStatus: fulfillment(o),
          customerId: o.buyer?.username ? (custMap.get(o.buyer.username) ?? null) : null,
        })
        .onConflictDoUpdate({
          target: [schema.orders.storeId, schema.orders.externalId],
          set: {
            placedAt: excluded("placed_at"),
            currency: excluded("currency"),
            subtotalCents: excluded("subtotal_cents"),
            discountCents: excluded("discount_cents"),
            shippingCents: excluded("shipping_cents"),
            taxCents: excluded("tax_cents"),
            totalCents: excluded("total_cents"),
            refundedCents: excluded("refunded_cents"),
            feesCents: excluded("fees_cents"),
            paymentStatus: excluded("payment_status"),
            fulfillmentStatus: excluded("fulfillment_status"),
            customerId: excluded("customer_id"),
          },
        })
        .returning({ id: schema.orders.id });
      await tx.delete(schema.orderLines).where(eq(schema.orderLines.orderId, row.id));
      if (o.lineItems.length) {
        await tx.insert(schema.orderLines).values(
          o.lineItems.map((l) => ({
            orderId: row.id,
            userId: store.userId,
            productId: l.legacyItemId ? (prodMap.get(l.legacyItemId) ?? null) : null,
            title: l.title,
            sku: l.sku || null,
            quantity: l.quantity,
            unitPriceCents: Math.round(cents(l.lineItemCost) / Math.max(1, l.quantity)),
            // eBay has no product cost; use the cost the member entered in Echelon.
            unitCostCents: l.legacyItemId ? (prodCost.get(l.legacyItemId) ?? null) : null,
          })),
        );
      }
    });
  }
}

export async function syncEbayStore(storeId: string) {
  const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, storeId));
  if (!store || store.platform !== "ebay" || store.status === "disconnected" || store.status === "needs_reauth") return;
  const started = new Date();
  await db.update(schema.stores).set({ status: "syncing" }).where(eq(schema.stores.id, store.id));
  try {
    const firstSync = !store.lastSyncedAt;
    const since = firstSync ? new Date(Date.now() - INITIAL_DAYS * 86400_000) : new Date(store.lastSyncedAt!.getTime() - 15 * 60 * 1000);
    const filter = encodeURIComponent(`lastmodifieddate:[${since.toISOString()}..]`);
    let offset = 0;
    let count = 0;
    for (;;) {
      const page = await ebayGet<{ orders?: EbayOrder[]; total: number }>(store.id, `/sell/fulfillment/v1/order?filter=${filter}&limit=200&offset=${offset}`);
      const orders = page.orders ?? [];
      await upsertEbayOrders(store, orders);
      count += orders.length;
      offset += orders.length;
      if (!orders.length || offset >= page.total) break;
    }
    await db.update(schema.stores).set({ status: "connected", lastSyncedAt: started, lastError: null }).where(eq(schema.stores.id, store.id));
    if (firstSync) await logActivity(store.userId, "store.synced", `${store.name} synced: ${count} eBay orders from the last ${INITIAL_DAYS} days`, { storeId: store.id });
    return { orders: count };
  } catch (e) {
    const reauth = e instanceof EbayReauthRequired;
    const message = e instanceof Error ? e.message : "Sync failed";
    await db.update(schema.stores).set({ status: reauth ? "needs_reauth" : "error", lastError: message }).where(eq(schema.stores.id, store.id));
    await logActivity(store.userId, "store.sync_failed", `${store.name}: ${message}`, { storeId: store.id, level: "error" });
  }
}

