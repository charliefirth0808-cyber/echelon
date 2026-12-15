import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";

// Generates clearly labeled sample stores (is_demo = true) so members can explore
// the dashboard before connecting a real store. Deterministic per user.

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEMO_STORES = [
  { key: "main", platform: "shopify" as const, name: "Demo · Main Store", share: 0.52, feePct: 0.029, feeFixed: 30 },
  { key: "outlet", platform: "shopify" as const, name: "Demo · Outlet", share: 0.21, feePct: 0.029, feeFixed: 30 },
  { key: "ebay", platform: "ebay" as const, name: "Demo · eBay Store", share: 0.27, feePct: 0.1325, feeFixed: 30 },
];

// [title, sku, price, cost, inventory, store key, popularity]
const DEMO_PRODUCTS: [string, string, number, number, number, string, number][] = [
  ["Minimal Leather Watch", "EC-WAT-01", 4999, 1500, 86, "main", 5],
  ["Magnetic Phone Stand", "EC-STD-04", 2499, 620, 140, "main", 7],
  ["Posture Corrector Pro", "EC-POS-03", 3999, 1100, 58, "main", 3],
  ["Ceramic Pour-Over Set", "EC-POR-11", 3499, 1050, 34, "main", 2],
  ["Silk Sleep Pillowcase", "EC-PIL-02", 3499, 980, 22, "outlet", 5],
  ["Cable Organizer Kit", "EC-CBL-09", 1499, 310, 210, "outlet", 6],
  ["LED Sunset Lamp", "EC-LMP-07", 2999, 840, 0, "ebay", 5],
  ["Mini Portable Blender", "EC-BLD-05", 4499, 1650, 31, "ebay", 3],
  ["Car Seat Gap Filler", "EC-CAR-06", 1999, 475, 9, "ebay", 4],
  ["Wireless Charging Pad", "EC-CHG-08", 2799, 760, 64, "ebay", 3],
];

const FIRST = ["Ava", "Liam", "Mia", "Noah", "Sofia", "Ethan", "Chloe", "Marcus", "Jordan", "Emma", "Lucas", "Zoe", "Mason", "Lily", "Owen", "Grace", "Leo", "Nora", "Eli", "Ruby"];
const LAST = ["Thompson", "Carter", "Johnson", "Patel", "Reyes", "Brooks", "Kim", "Lee", "Miles", "Garcia", "Nguyen", "Walker", "Hall", "Young", "King", "Wright", "Lopez", "Hill", "Scott", "Green"];

export async function hasDemoData(userId: string) {
  const row = await db.query.stores.findFirst({
    where: and(eq(schema.stores.userId, userId), eq(schema.stores.isDemo, true)),
    columns: { id: true },
  });
  return Boolean(row);
}

export async function loadDemoData(userId: string, now = new Date()) {
  if (await hasDemoData(userId)) return;
  const rand = rng(parseInt(userId.replace(/-/g, "").slice(0, 8), 16));
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

  await db.transaction(async (tx) => {
    const storeRows = await tx
      .insert(schema.stores)
      .values(
        DEMO_STORES.map((s) => ({
          userId,
          platform: s.platform,
          externalId: `demo-${s.key}`,
          name: s.name,
          status: "connected" as const,
          isDemo: true,
          lastSyncedAt: now,
        })),
      )
      .returning({ id: schema.stores.id, externalId: schema.stores.externalId });
    const storeId = (key: string) => storeRows.find((r) => r.externalId === `demo-${key}`)!.id;

    const productRows = await tx
      .insert(schema.products)
      .values(
        DEMO_PRODUCTS.map(([title, sku, price, cost, inv, key]) => ({
          userId,
          storeId: storeId(key),
          externalId: `demo-${sku}`,
          title,
          sku,
          priceCents: price,
          costCents: cost,
          inventory: inv,
          status: inv === 0 ? "out_of_stock" : "active",
        })),
      )
      .returning();

    const customerRows: { id: string; storeId: string }[] = [];
    for (const s of DEMO_STORES) {
      // Most shoppers buy once; a loyal core comes back.
      const count = Math.round(3200 * s.share) + 40;
      const rows = await tx
        .insert(schema.customers)
        .values(
          Array.from({ length: count }, (_, i) => {
            const f = pick(FIRST);
            const l = pick(LAST);
            return {
              userId,
              storeId: storeId(s.key),
              externalId: `demo-${s.key}-c${i}`,
              name: `${f} ${l}`,
              email: `${f}.${l}${i}@demo.example`.toLowerCase(),
            };
          }),
        )
        .returning({ id: schema.customers.id, storeId: schema.customers.storeId });
      customerRows.push(...rows);
    }

    const DAYS = 400;
    let seq = 1000;
    type OrderIn = typeof schema.orders.$inferInsert;
    type LineIn = Omit<typeof schema.orderLines.$inferInsert, "orderId">;
    const batch: { order: OrderIn; lines: LineIn[] }[] = [];

    for (let day = DAYS; day >= 0; day--) {
      const t = DAYS - day;
      const daily = 14 * (0.55 + (t / DAYS) * 0.6) * (1 + 0.18 * Math.sin(t / 6.1) + 0.1 * Math.sin(t * 1.3)) * (day % 7 === 0 || day % 7 === 6 ? 1.15 : 1);
      for (const s of DEMO_STORES) {
        const n = Math.round(daily * s.share * (0.75 + rand() * 0.5));
        const prods = productRows.filter((p) => p.storeId === storeId(s.key));
        const custs = customerRows.filter((c) => c.storeId === storeId(s.key));
        for (let k = 0; k < n; k++) {
          const hour = 7 + Math.floor(rand() * 16);
          const placedAt = new Date(now.getTime() - day * 86400000 - (now.getUTCHours() - hour) * 3600000 - Math.floor(rand() * 3600000));
          if (placedAt > now) continue;
          const weighted = prods.flatMap((p) => Array(DEMO_PRODUCTS.find((d) => d[1] === p.sku)![6]).fill(p));
          const lineCount = rand() < 0.18 ? 2 : 1;
          const lines: LineIn[] = [];
          for (let li = 0; li < lineCount; li++) {
            const p = pick(weighted);
            const qty = rand() < 0.15 ? 2 : 1;
            lines.push({ userId, productId: p.id, title: p.title, sku: p.sku, quantity: qty, unitPriceCents: p.priceCents, unitCostCents: p.costCents });
          }
          const subtotal = lines.reduce((a, l) => a + l.quantity * l.unitPriceCents, 0);
          const discount = rand() < 0.2 ? Math.round(subtotal * 0.1) : 0;
          const shipping = subtotal - discount >= 3500 ? 0 : 499;
          const tax = Math.round((subtotal - discount) * 0.07);
          const total = subtotal - discount + shipping + tax;
          const roll = rand();
          const cancelled = roll < 0.01;
          const refunded = !cancelled && roll < 0.04;
          const ageDays = (now.getTime() - placedAt.getTime()) / 86400000;
          seq += 1;
          batch.push({
            order: {
              userId,
              storeId: storeId(s.key),
              externalId: `demo-${s.key}-${seq}`,
              number: s.platform === "ebay" ? `EB-${seq + 6000}` : `#${seq}`,
              placedAt,
              subtotalCents: subtotal,
              discountCents: discount,
              shippingCents: shipping,
              taxCents: tax,
              totalCents: total,
              refundedCents: refunded ? total : 0,
              feesCents: Math.round(total * s.feePct) + s.feeFixed,
              paymentStatus: cancelled ? "voided" : refunded ? "refunded" : "paid",
              fulfillmentStatus: cancelled ? "cancelled" : ageDays > 2 || rand() < 0.4 ? "fulfilled" : "unfulfilled",
              customerId: (rand() < 0.35 ? custs[Math.floor(rand() * custs.length * 0.12)] : pick(custs)).id,
            },
            lines,
          });
        }
      }
    }

    for (let i = 0; i < batch.length; i += 500) {
      const chunk = batch.slice(i, i + 500);
      const inserted = await tx
        .insert(schema.orders)
        .values(chunk.map((b) => b.order))
        .returning({ id: schema.orders.id, externalId: schema.orders.externalId });
      const idByExt = new Map(inserted.map((r) => [r.externalId, r.id]));
      await tx
        .insert(schema.orderLines)
        .values(chunk.flatMap((b) => b.lines.map((l) => ({ ...l, orderId: idByExt.get(b.order.externalId)! }))));
    }
  });

  await logActivity(userId, "demo.loaded", "Demo data loaded: 3 sample stores (not real)");
}

export async function removeDemoData(userId: string) {
  // Cascades delete the demo stores' products, customers, orders and lines.
  await db.delete(schema.stores).where(and(eq(schema.stores.userId, userId), eq(schema.stores.isDemo, true)));
  await db.delete(schema.activityEvents).where(and(eq(schema.activityEvents.userId, userId), eq(schema.activityEvents.type, "demo.loaded")));
}
