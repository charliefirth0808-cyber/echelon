import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { ReauthRequired } from "./auth";
import { cents, shopifyGql, ShopifyError } from "./client";

// Shopify only exposes the last 60 days of orders with read_orders (older ones need read_all_orders).
const INITIAL_DAYS = 60;

type Money = { shopMoney: { amount: string } } | null;

const PRODUCT_FIELDS = `
  id title status handle onlineStoreUrl totalInventory
  featuredMedia { preview { image { url } } }
  variants(first: 1) { nodes { price sku inventoryItem { unitCost { amount } } } }`;

interface ShopifyProduct {
  id: string;
  title: string;
  status: string;
  handle: string;
  onlineStoreUrl: string | null;
  totalInventory: number | null;
  featuredMedia: { preview: { image: { url: string } | null } | null } | null;
  variants: { nodes: { price: string; sku: string | null; inventoryItem: { unitCost: { amount: string } | null } | null }[] };
}

const orderFields = (withCustomer: boolean) => `
  id name createdAt processedAt cancelledAt currencyCode
  displayFinancialStatus displayFulfillmentStatus
  subtotalPriceSet { shopMoney { amount } }
  totalShippingPriceSet { shopMoney { amount } }
  totalTaxSet { shopMoney { amount } }
  totalPriceSet { shopMoney { amount } }
  totalRefundedSet { shopMoney { amount } }
  transactions(first: 20) { kind status fees { amount { amount } } }
  ${withCustomer ? "customer { id displayName defaultEmailAddress { emailAddress } }" : ""}
  lineItems(first: 100) { nodes {
    title sku quantity
    originalUnitPriceSet { shopMoney { amount } }
    originalTotalSet { shopMoney { amount } }
    product { id }
    variant { inventoryItem { unitCost { amount } } }
  } }`;

interface ShopifyOrder {
  id: string;
  name: string;
  createdAt: string;
  processedAt: string;
  cancelledAt: string | null;
  currencyCode: string;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string;
  subtotalPriceSet: Money;
  totalShippingPriceSet: Money;
  totalTaxSet: Money;
  totalPriceSet: Money;
  totalRefundedSet: Money;
  transactions?: { kind: string; status: string; fees: { amount: { amount: string } }[] }[];
  customer?: { id: string; displayName: string | null; defaultEmailAddress: { emailAddress: string } | null } | null;
  lineItems: {
    nodes: {
      title: string;
      sku: string | null;
      quantity: number;
      originalUnitPriceSet: Money;
      originalTotalSet: Money;
      product: { id: string } | null;
      variant: { inventoryItem: { unitCost: { amount: string } | null } | null } | null;
    }[];
  };
}

type StoreRef = { id: string; userId: string; currency: string };

const amt = (m: Money) => cents(m?.shopMoney.amount);

async function upsertProducts(store: StoreRef, items: ShopifyProduct[]) {
  if (!items.length) return;
  const now = new Date();
  await db
    .insert(schema.products)
    .values(
      items.map((p) => {
        const v = p.variants.nodes[0];
        const cost = v?.inventoryItem?.unitCost?.amount;
        return {
          userId: store.userId,
          storeId: store.id,
          externalId: p.id,
          title: p.title,
          sku: v?.sku || null,
          priceCents: cents(v?.price),
          costCents: cost ? cents(cost) : null,
          inventory: p.totalInventory,
          status: p.status.toLowerCase(),
          imageUrl: p.featuredMedia?.preview?.image?.url ?? null,
          listingUrl: p.onlineStoreUrl,
          updatedAt: now,
        };
      }),
    )
    .onConflictDoUpdate({
      target: [schema.products.storeId, schema.products.externalId],
      set: {
        title: sqlExcluded("title"),
        sku: sqlExcluded("sku"),
        priceCents: sqlExcluded("price_cents"),
        // Keep a cost the member typed in if Shopify has none.
        costCents: sqlRaw("coalesce(excluded.cost_cents, products.cost_cents)"),
        inventory: sqlExcluded("inventory"),
        status: sqlExcluded("status"),
        imageUrl: sqlExcluded("image_url"),
        listingUrl: sqlExcluded("listing_url"),
        updatedAt: now,
      },
    });
}

const sqlExcluded = (col: string) => sql.raw(`excluded.${col}`);
const sqlRaw = (s: string) => sql.raw(s);

function paymentStatus(o: ShopifyOrder) {
  const s = (o.displayFinancialStatus ?? "pending").toLowerCase();
  return s; // paid, pending, authorized, partially_paid, partially_refunded, refunded, voided, expired
}

function fulfillmentStatus(o: ShopifyOrder) {
  if (o.cancelledAt) return "cancelled";
  const s = o.displayFulfillmentStatus.toLowerCase();
  return s === "fulfilled" ? "fulfilled" : s === "partially_fulfilled" ? "partially_fulfilled" : "unfulfilled";
}

async function upsertOrders(store: StoreRef, items: ShopifyOrder[]) {
  if (!items.length) return;
  // Customers first, so orders can point at them.
  const custMap = new Map<string, string>();
  const custs = items.map((o) => o.customer).filter((c): c is NonNullable<typeof c> => Boolean(c));
  if (custs.length) {
    const unique = [...new Map(custs.map((c) => [c.id, c])).values()];
    const rows = await db
      .insert(schema.customers)
      .values(
        unique.map((c) => ({
          userId: store.userId,
          storeId: store.id,
          externalId: c.id,
          name: c.displayName,
          email: c.defaultEmailAddress?.emailAddress ?? null,
        })),
      )
      .onConflictDoUpdate({
        target: [schema.customers.storeId, schema.customers.externalId],
        set: { name: sqlExcluded("name"), email: sqlExcluded("email") },
      })
      .returning({ id: schema.customers.id, externalId: schema.customers.externalId });
    rows.forEach((r) => custMap.set(r.externalId, r.id));
  }

  // Product ids referenced by line items.
  const productExt = [...new Set(items.flatMap((o) => o.lineItems.nodes.map((l) => l.product?.id).filter(Boolean) as string[]))];
  const prodMap = new Map<string, string>();
  const prodCost = new Map<string, number | null>();
  if (productExt.length) {
    const rows = await db
      .select({ id: schema.products.id, externalId: schema.products.externalId, cost: schema.products.costCents })
      .from(schema.products)
      .where(and(eq(schema.products.storeId, store.id), inArray(schema.products.externalId, productExt)));
    rows.forEach((r) => {
      prodMap.set(r.externalId, r.id);
      prodCost.set(r.externalId, r.cost);
    });
  }

  for (const o of items) {
    const lines = o.lineItems.nodes;
    const subtotalAfterDiscounts = amt(o.subtotalPriceSet);
    const originalSubtotal = lines.reduce((a, l) => a + amt(l.originalTotalSet), 0);
    // Revenue in Echelon = subtotal − discounts + shipping. Shopify gives the subtotal after
    // discounts, so the discount is the gap to the lines' original prices.
    const subtotal = Math.max(originalSubtotal, subtotalAfterDiscounts);
    const discount = subtotal - subtotalAfterDiscounts;
    // Shopify Payments reports its processing fees per transaction; other gateways don't.
    const feeList = (o.transactions ?? []).filter((tx) => tx.status === "SUCCESS").flatMap((tx) => tx.fees);
    const fees = feeList.length ? feeList.reduce((a, f) => a + cents(f.amount.amount), 0) : null;
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(schema.orders)
        .values({
          userId: store.userId,
          storeId: store.id,
          externalId: o.id,
          number: o.name,
          placedAt: new Date(o.processedAt || o.createdAt),
          currency: o.currencyCode,
          subtotalCents: subtotal,
          discountCents: discount,
          shippingCents: amt(o.totalShippingPriceSet),
          taxCents: amt(o.totalTaxSet),
          totalCents: amt(o.totalPriceSet),
          refundedCents: amt(o.totalRefundedSet),
          feesCents: fees,
          paymentStatus: paymentStatus(o),
          fulfillmentStatus: fulfillmentStatus(o),
          customerId: o.customer ? (custMap.get(o.customer.id) ?? null) : null,
        })
        .onConflictDoUpdate({
          target: [schema.orders.storeId, schema.orders.externalId],
          set: {
            number: sqlExcluded("number"),
            placedAt: sqlExcluded("placed_at"),
            currency: sqlExcluded("currency"),
            subtotalCents: sqlExcluded("subtotal_cents"),
            discountCents: sqlExcluded("discount_cents"),
            shippingCents: sqlExcluded("shipping_cents"),
            taxCents: sqlExcluded("tax_cents"),
            totalCents: sqlExcluded("total_cents"),
            refundedCents: sqlExcluded("refunded_cents"),
            feesCents: sqlExcluded("fees_cents"),
            paymentStatus: sqlExcluded("payment_status"),
            fulfillmentStatus: sqlExcluded("fulfillment_status"),
            customerId: sqlRaw("coalesce(excluded.customer_id, orders.customer_id)"),
          },
        })
        .returning({ id: schema.orders.id });
      await tx.delete(schema.orderLines).where(eq(schema.orderLines.orderId, row.id));
      if (lines.length) {
        await tx.insert(schema.orderLines).values(
          lines.map((l) => {
            const cost = l.variant?.inventoryItem?.unitCost?.amount;
            return {
              orderId: row.id,
              userId: store.userId,
              productId: l.product ? (prodMap.get(l.product.id) ?? null) : null,
              title: l.title,
              sku: l.sku || null,
              quantity: l.quantity,
              unitPriceCents: amt(l.originalUnitPriceSet),
              // Shopify's cost when it has one, otherwise the cost the member entered in Echelon.
              unitCostCents: cost ? cents(cost) : l.product ? (prodCost.get(l.product.id) ?? null) : null,
            };
          }),
        );
      }
    });
  }
}

// Customer names and emails are protected data that Shopify must approve. Until it does, sync
// orders without them instead of failing.
let customerFieldsBlocked = false;
const isCustomerAccessError = (e: unknown) =>
  e instanceof ShopifyError && /customer|protected|not approved|access denied/i.test(e.message);

async function fetchOrdersPage(storeId: string, q: string, after: string | null) {
  const run = (withCustomer: boolean) =>
    shopifyGql<{ orders: { nodes: ShopifyOrder[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }>(
      storeId,
      `query($q: String!, $after: String) {
        orders(first: 50, after: $after, query: $q, sortKey: UPDATED_AT) {
          nodes { ${orderFields(withCustomer)} }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { q, after },
    );
  if (!customerFieldsBlocked) {
    try {
      return await run(true);
    } catch (e) {
      if (!isCustomerAccessError(e)) throw e;
      customerFieldsBlocked = true;
    }
  }
  return run(false);
}

export async function syncProducts(store: StoreRef) {
  let after: string | null = null;
  let count = 0;
  do {
    const data: { products: { nodes: ShopifyProduct[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await shopifyGql(
        store.id,
        `query($after: String) { products(first: 100, after: $after) { nodes { ${PRODUCT_FIELDS} } pageInfo { hasNextPage endCursor } } }`,
        { after },
      );
    await upsertProducts(store, data.products.nodes);
    count += data.products.nodes.length;
    after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
  } while (after);
  return count;
}

export async function syncOrdersSince(store: StoreRef, since: Date) {
  const q = `updated_at:>='${since.toISOString()}'`;
  let after: string | null = null;
  let count = 0;
  do {
    const data = await fetchOrdersPage(store.id, q, after);
    await upsertOrders(store, data.orders.nodes);
    count += data.orders.nodes.length;
    after = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
  } while (after);
  return count;
}

/** Full or incremental sync of one Shopify store. Never throws; records the result on the store. */
export async function syncShopifyStore(storeId: string) {
  const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, storeId));
  if (!store || store.platform !== "shopify" || store.status === "disconnected" || store.status === "needs_reauth") return;
  const started = new Date();
  await db.update(schema.stores).set({ status: "syncing" }).where(eq(schema.stores.id, store.id));
  const ref = { id: store.id, userId: store.userId, currency: store.currency };
  try {
    const firstSync = !store.lastSyncedAt;
    const since = firstSync
      ? new Date(Date.now() - INITIAL_DAYS * 86400_000)
      : new Date(store.lastSyncedAt!.getTime() - 10 * 60 * 1000);
    const products = await syncProducts(ref);
    const orders = await syncOrdersSince(ref, since);
    await db
      .update(schema.stores)
      .set({ status: "connected", lastSyncedAt: started, lastError: null })
      .where(eq(schema.stores.id, store.id));
    if (firstSync) {
      await logActivity(store.userId, "store.synced", `${store.name} synced: ${orders} orders from the last ${INITIAL_DAYS} days, ${products} products`, {
        storeId: store.id,
      });
    }
    return { orders, products };
  } catch (e) {
    const reauth = e instanceof ReauthRequired;
    const message = e instanceof Error ? e.message : "Sync failed";
    await db
      .update(schema.stores)
      .set({ status: reauth ? "needs_reauth" : "error", lastError: message })
      .where(eq(schema.stores.id, store.id));
    await logActivity(store.userId, "store.sync_failed", `${store.name}: ${message}`, { storeId: store.id, level: "error" });
  }
}

/** Fetches and stores a single order (used by webhooks). */
export async function syncOneOrder(storeId: string, orderGid: string) {
  const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, storeId));
  if (!store || store.status === "disconnected") return;
  const run = (withCustomer: boolean) =>
    shopifyGql<{ order: ShopifyOrder | null }>(storeId, `query($id: ID!) { order(id: $id) { ${orderFields(withCustomer)} } }`, {
      id: orderGid,
    });
  let data;
  try {
    data = customerFieldsBlocked ? await run(false) : await run(true);
  } catch (e) {
    if (!isCustomerAccessError(e)) throw e;
    customerFieldsBlocked = true;
    data = await run(false);
  }
  if (data.order) await upsertOrders({ id: store.id, userId: store.userId, currency: store.currency }, [data.order]);
}

export async function syncOneProduct(storeId: string, productGid: string) {
  const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, storeId));
  if (!store || store.status === "disconnected") return;
  const data = await shopifyGql<{ product: ShopifyProduct | null }>(storeId, `query($id: ID!) { product(id: $id) { ${PRODUCT_FIELDS} } }`, {
    id: productGid,
  });
  if (data.product) await upsertProducts({ id: store.id, userId: store.userId, currency: store.currency }, [data.product]);
}

export const WEBHOOK_TOPICS = ["APP_UNINSTALLED", "ORDERS_CREATE", "ORDERS_UPDATED", "PRODUCTS_CREATE", "PRODUCTS_UPDATE", "PRODUCTS_DELETE"] as const;

/**
 * Subscribes to the webhooks Echelon uses. Order webhooks need Shopify's protected customer data
 * approval; until the app has it they're skipped, and the daily sync plus Sync now cover orders.
 */
export async function registerWebhooks(storeId: string, uri: string) {
  const skipped: string[] = [];
  for (const topic of WEBHOOK_TOPICS) {
    const res = await shopifyGql<{ webhookSubscriptionCreate: { userErrors: { message: string }[] } }>(
      storeId,
      `mutation($topic: WebhookSubscriptionTopic!, $uri: String!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: { uri: $uri, format: JSON }) { userErrors { message } }
      }`,
      { topic, uri },
    );
    const errs = res.webhookSubscriptionCreate.userErrors.filter((e) => !/already been taken|already exists/i.test(e.message));
    if (!errs.length) continue;
    if (topic !== "APP_UNINSTALLED" && /protected customer data|not approved/i.test(errs[0].message)) {
      skipped.push(topic);
      continue;
    }
    throw new ShopifyError(`Couldn't subscribe to ${topic}: ${errs[0].message}`);
  }
  return { skipped };
}

export async function shopInfo(storeId: string) {
  const d = await shopifyGql<{ shop: { name: string; currencyCode: string; myshopifyDomain: string } }>(
    storeId,
    `{ shop { name currencyCode myshopifyDomain } }`,
  );
  return d.shop;
}
