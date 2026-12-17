import "server-only";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ScanError, normalizeHost } from "./fetch";
import { scanStorefront } from "./scan";

type Competitor = typeof schema.competitors.$inferSelect;

const AD_HOSTS = /(^|\.)(facebook|fb|instagram|tiktok|youtube|google)\.com$|(^|\.)fb\.me$/;

/** The storefront host to analyze for a competitor, or null when the link is an ad/social page. */
export function storefrontHost(c: Pick<Competitor, "domain" | "url">) {
  if (c.domain) return c.domain;
  const host = c.url ? normalizeHost(c.url) : null;
  return host && !AD_HOSTS.test(host) ? host : null;
}

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Scans a competitor's storefront and records what changed since the last scan. Never throws. */
export async function scanCompetitor(c: Competitor): Promise<{ ok: boolean; error?: string }> {
  const host = storefrontHost(c);
  if (!host) return { ok: false, error: "No store link to analyze." };
  const started = new Date();
  try {
    const scan = await scanStorefront(host, { products: true });
    const firstScan = !c.isShopify || !c.lastScannedAt;
    const existing = new Map(
      (
        await db
          .select({ externalId: schema.competitorProducts.externalId, priceCents: schema.competitorProducts.priceCents, removedAt: schema.competitorProducts.removedAt })
          .from(schema.competitorProducts)
          .where(eq(schema.competitorProducts.competitorId, c.id))
      ).map((r) => [r.externalId, r]),
    );
    const rank = new Map(scan.bestsellers.map((h, i) => [h, i + 1]));
    const changes: (typeof schema.competitorChanges.$inferInsert)[] = [];

    for (let i = 0; i < scan.products.length; i += 200) {
      const batch = scan.products.slice(i, i + 200).map((p) => ({
        userId: c.userId,
        competitorId: c.id,
        ...p,
        bestsellerRank: rank.get(p.handle) ?? null,
        firstSeenAt: started,
        lastSeenAt: started,
        removedAt: null,
      }));
      await db
        .insert(schema.competitorProducts)
        .values(batch)
        .onConflictDoUpdate({
          target: [schema.competitorProducts.competitorId, schema.competitorProducts.externalId],
          set: {
            handle: sql`excluded.handle`,
            title: sql`excluded.title`,
            productType: sql`excluded.product_type`,
            priceCents: sql`excluded.price_cents`,
            compareAtCents: sql`excluded.compare_at_cents`,
            available: sql`excluded.available`,
            imageUrl: sql`excluded.image_url`,
            publishedAt: sql`excluded.published_at`,
            bestsellerRank: sql`excluded.bestseller_rank`,
            lastSeenAt: sql`excluded.last_seen_at`,
            removedAt: sql`null`,
          },
        });
    }

    if (!firstScan) {
      for (const p of scan.products) {
        const old = existing.get(p.externalId);
        if (!old || old.removedAt) changes.push({ userId: c.userId, competitorId: c.id, kind: "new", title: p.title, detail: `Added at ${money(p.priceCents)}` });
        else if (old.priceCents && p.priceCents && Math.abs(p.priceCents - old.priceCents) >= 50)
          changes.push({ userId: c.userId, competitorId: c.id, kind: p.priceCents > old.priceCents ? "price_up" : "price_down", title: p.title, detail: `${money(old.priceCents)} → ${money(p.priceCents)}` });
      }
    }
    // Products no longer listed: often dropped because they didn't sell.
    const gone = await db
      .update(schema.competitorProducts)
      .set({ removedAt: started, bestsellerRank: null })
      .where(and(eq(schema.competitorProducts.competitorId, c.id), isNull(schema.competitorProducts.removedAt), lt(schema.competitorProducts.lastSeenAt, started)))
      .returning({ title: schema.competitorProducts.title });
    if (!firstScan) for (const g of gone) changes.push({ userId: c.userId, competitorId: c.id, kind: "removed", title: g.title, detail: "No longer on their store" });
    if (changes.length) await db.insert(schema.competitorChanges).values(changes.slice(0, 60));

    await db
      .update(schema.competitors)
      .set({ domain: scan.host, isShopify: true, profile: scan.profile, lastScannedAt: started, scanError: null })
      .where(eq(schema.competitors.id, c.id));
    return { ok: true };
  } catch (e) {
    const msg = e instanceof ScanError ? e.message : "The store couldn't be read right now. Try again later.";
    if (!(e instanceof ScanError)) console.error("competitor scan", c.id, e);
    await db
      .update(schema.competitors)
      .set({ domain: c.domain ?? host, lastScannedAt: started, scanError: msg, isShopify: c.isShopify && !/Shopify/.test(msg) ? c.isShopify : false })
      .where(eq(schema.competitors.id, c.id));
    return { ok: false, error: msg };
  }
}

/** Scans the member's own Shopify storefront for store-level facts (free shipping, reviews, apps). Never throws. */
export async function scanOwnStore(store: typeof schema.stores.$inferSelect) {
  if (store.platform !== "shopify" || store.isDemo) return null;
  try {
    const scan = await scanStorefront(store.externalId, { products: false });
    const row = { storeId: store.id, userId: store.userId, profile: scan.profile, scanError: null, scannedAt: new Date() };
    await db.insert(schema.storeProfiles).values(row).onConflictDoUpdate({ target: schema.storeProfiles.storeId, set: row });
    return scan.profile;
  } catch (e) {
    const msg = e instanceof ScanError ? e.message : "Couldn't read your storefront.";
    const row = { storeId: store.id, userId: store.userId, profile: null, scanError: msg, scannedAt: new Date() };
    await db.insert(schema.storeProfiles).values(row).onConflictDoUpdate({ target: schema.storeProfiles.storeId, set: { scanError: msg, scannedAt: row.scannedAt } });
    return null;
  }
}
