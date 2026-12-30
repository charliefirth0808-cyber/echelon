import { and, eq, inArray, isNotNull, lt, or, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { SYNCABLE, syncStore } from "@/integrations/sync-store";
import { syncableAdAccounts, syncAdAccount } from "@/lib/ads/connect";
import { env } from "@/lib/env";
import { scanCompetitor, scanOwnStore } from "@/lib/competitors/store";

export const maxDuration = 300;

// Daily safety net behind webhooks: catches anything missed and keeps refresh tokens fresh.
export async function GET(req: Request) {
  const secret = env().CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const stores = await db
    .select({ id: schema.stores.id })
    .from(schema.stores)
    .where(and(inArray(schema.stores.platform, [...SYNCABLE]), eq(schema.stores.isDemo, false), inArray(schema.stores.status, ["connected", "error", "syncing"])));
  const started = Date.now();
  // Connected ad accounts first: each is a handful of small requests.
  const adAccounts = await syncableAdAccounts();
  let adsSynced = 0;
  for (const a of adAccounts) {
    if (Date.now() - started > 60_000) break;
    if (await syncAdAccount(a.id)) adsSynced++;
  }
  let done = 0;
  for (const s of stores) {
    if (Date.now() - started > 200_000) break;
    await syncStore(s.id);
    done++;
  }
  // Competitor stores: recheck each daily so new products, removals and price changes show up.
  const cutoff = new Date(Date.now() - 20 * 3_600_000);
  const comps = await db
    .select()
    .from(schema.competitors)
    .where(and(isNotNull(schema.competitors.domain), or(isNull(schema.competitors.isShopify), eq(schema.competitors.isShopify, true)), or(isNull(schema.competitors.lastScannedAt), lt(schema.competitors.lastScannedAt, cutoff))))
    .limit(200);
  let scanned = 0;
  for (let i = 0; i < comps.length; i += 4) {
    if (Date.now() - started > 270_000) break;
    await Promise.all(comps.slice(i, i + 4).map(scanCompetitor));
    scanned += Math.min(4, comps.length - i);
  }
  // Members' own storefronts (for shipping/reviews/apps comparisons), only for those tracking competitors.
  const owners = [...new Set(comps.map((c) => c.userId))];
  if (owners.length && Date.now() - started < 280_000) {
    const own = await db.select().from(schema.stores).where(and(inArray(schema.stores.userId, owners), eq(schema.stores.platform, "shopify"), eq(schema.stores.isDemo, false)));
    for (const s of own) {
      if (Date.now() - started > 290_000) break;
      await scanOwnStore(s);
    }
  }
  return NextResponse.json({ stores: stores.length, synced: done, competitors: comps.length, scanned, adAccounts: adAccounts.length, adsSynced });
}
