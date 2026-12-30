import "server-only";
import { and, asc, desc, eq, gte, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { userStores } from "@/lib/analytics";
import { addDays, formatYMD, localYMD } from "@/lib/dates";
import { productStats } from "@/lib/insights/stats";
import { judgeAd, resolveMargin, type AdJudgement, type MarginSource } from "./verdict";

export const AD_PERIODS = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];
export type AdPeriod = "all" | "7d" | "30d";
export const adPeriod = (v: string | undefined): AdPeriod => (v === "7d" || v === "30d" ? v : "all");

export interface AdRow {
  id: string;
  name: string;
  platform: string;
  productId: string | null;
  productTitle: string | null;
  marginPct: number | null;
  stopped: boolean;
  /** Numbers come from a connected ad account, not from typing. */
  synced: boolean;
  spend: number;
  orders: number;
  revenue: number;
  days: number; // days with numbers in the period
  lastDay: string | null;
  margin: number | null;
  marginSource: MarginSource;
  judgement: AdJudgement;
}

export const todayFor = (tz: string) => formatYMD(localYMD(new Date(), tz));

/** The member's products, for the "which product is this ad for" list. */
export async function adProducts(userId: string) {
  return db
    .select({ id: schema.products.id, title: schema.products.title, priceCents: schema.products.priceCents, costCents: schema.products.costCents, storeId: schema.products.storeId })
    .from(schema.products)
    .where(and(eq(schema.products.userId, userId), ne(schema.products.status, "archived")))
    .orderBy(asc(schema.products.title))
    .limit(500);
}

/** Every ad with its totals for the period and its keep / watch / kill verdict. */
export async function loadAds(userId: string, tz: string, period: AdPeriod = "all") {
  const from = period === "all" ? null : formatYMD(addDays(localYMD(new Date(), tz), period === "7d" ? -6 : -29));
  const [rows, sums, products] = await Promise.all([
    db.select().from(schema.ads).where(eq(schema.ads.userId, userId)).orderBy(desc(schema.ads.createdAt)),
    db
      .select({
        adId: schema.adEntries.adId,
        spend: sql<number>`coalesce(sum(${schema.adEntries.spendCents}), 0)::int`,
        orders: sql<number>`coalesce(sum(${schema.adEntries.orders}), 0)::int`,
        revenue: sql<number>`coalesce(sum(${schema.adEntries.revenueCents}), 0)::int`,
        days: sql<number>`count(*)::int`,
        lastDay: sql<string | null>`max(${schema.adEntries.day})`,
      })
      .from(schema.adEntries)
      .where(from ? and(eq(schema.adEntries.userId, userId), gte(schema.adEntries.day, from)) : eq(schema.adEntries.userId, userId))
      .groupBy(schema.adEntries.adId),
    adProducts(userId),
  ]);
  // Real 30-day margins (after cost, fees and refunds), only when an ad leans on a product for its break-even.
  const needsSales = rows.some((a) => a.productId && a.marginPct == null);
  const stats = needsSales ? await productStats(userId, (await userStores(userId)).map((s) => s.id)) : [];
  const sumBy = new Map(sums.map((s) => [s.adId, s]));
  const productBy = new Map(products.map((p) => [p.id, p]));
  const statBy = new Map(stats.map((s) => [s.id, s]));

  const ads: AdRow[] = rows.map((a) => {
    const s = sumBy.get(a.id);
    const p = a.productId ? productBy.get(a.productId) : undefined;
    const stat = a.productId ? statBy.get(a.productId) : undefined;
    const { margin, source } = resolveMargin({
      marginPct: a.marginPct,
      // The scorecard falls back to price minus cost when a product has no recent sales; only call it "sales" when it has some.
      salesMargin: stat && stat.revenue30 > 0 ? stat.margin : null,
      priceCents: p?.priceCents,
      costCents: p?.costCents,
    });
    const spend = s?.spend ?? 0;
    const orders = s?.orders ?? 0;
    const revenue = s?.revenue ?? 0;
    return {
      id: a.id,
      name: a.name,
      platform: a.platform,
      productId: a.productId,
      productTitle: p?.title ?? null,
      marginPct: a.marginPct,
      stopped: a.stoppedAt != null,
      synced: a.adAccountId != null,
      spend,
      orders,
      revenue,
      days: s?.days ?? 0,
      lastDay: s?.lastDay ?? null,
      margin,
      marginSource: source,
      judgement: judgeAd({ spend, revenue, orders, margin, priceCents: p?.priceCents }),
    };
  });
  return { ads, products };
}

export async function adEntriesFor(userId: string, adId: string) {
  return db
    .select()
    .from(schema.adEntries)
    .where(and(eq(schema.adEntries.adId, adId), eq(schema.adEntries.userId, userId)))
    .orderBy(desc(schema.adEntries.day))
    .limit(400);
}

/** The member's connected ad accounts. Display columns only: the token never leaves the server. */
export async function adAccountsFor(userId: string) {
  return db
    .select({
      id: schema.adAccounts.id,
      platform: schema.adAccounts.platform,
      name: schema.adAccounts.name,
      currency: schema.adAccounts.currency,
      enabled: schema.adAccounts.enabled,
      status: schema.adAccounts.status,
      lastSyncedAt: schema.adAccounts.lastSyncedAt,
      lastError: schema.adAccounts.lastError,
    })
    .from(schema.adAccounts)
    .where(eq(schema.adAccounts.userId, userId))
    .orderBy(asc(schema.adAccounts.platform), asc(schema.adAccounts.name));
}
export type AdAccountRow = Awaited<ReturnType<typeof adAccountsFor>>[number];
