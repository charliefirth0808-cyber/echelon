import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { totals, type StoreFilter } from "@/lib/analytics";
import { platformLabel } from "@/lib/ads/verdict";
import { addDays, formatYMD, parseYMD, type DateRange, type Granularity, type YMD } from "@/lib/dates";

export const EXPENSE_CATEGORIES = [
  { value: "ad_spend", label: "Ad spend" },
  { value: "apps_software", label: "Apps & software" },
  { value: "shipping_supplies", label: "Shipping & packaging" },
  { value: "samples", label: "Samples & product testing" },
  { value: "contractors", label: "Contractors & content" },
  { value: "transaction_fees", label: "Other fees" },
  { value: "other", label: "Other" },
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["value"];
export const categoryLabel = (c: string) => EXPENSE_CATEGORIES.find((x) => x.value === c)?.label ?? c;

export interface ExpenseHit {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  category: string;
  storeId: string | null;
  vendor: string | null;
  note: string | null;
  repeat: string;
  /** "ads" = spend logged in the Ad Tracker, not an expense row. It's edited there. */
  source?: "ads";
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * Expenses falling in [from, to) as calendar dates, with monthly ones expanded to each month.
 * Spend logged per day in the Ad Tracker counts as ad spend too, so net profit includes it everywhere.
 */
export async function expensesBetween(userId: string, from: YMD, to: YMD): Promise<ExpenseHit[]> {
  const fromS = formatYMD(from);
  const toS = formatYMD(to);
  const [rows, adRows] = await Promise.all([
    db
      .select()
      .from(schema.expenses)
      .where(and(eq(schema.expenses.userId, userId), sql`${schema.expenses.spentOn} < ${toS}`)),
    db
      .select({ id: schema.adEntries.id, day: schema.adEntries.day, spend: schema.adEntries.spendCents, name: schema.ads.name, platform: schema.ads.platform, storeId: schema.ads.storeId })
      .from(schema.adEntries)
      .innerJoin(schema.ads, eq(schema.ads.id, schema.adEntries.adId))
      .where(and(eq(schema.adEntries.userId, userId), sql`${schema.adEntries.day} >= ${fromS}`, sql`${schema.adEntries.day} < ${toS}`, sql`${schema.adEntries.spendCents} > 0`)),
  ]);
  const out: ExpenseHit[] = adRows.map((a) => ({ id: a.id, date: a.day, amount: a.spend, category: "ad_spend", storeId: a.storeId, vendor: platformLabel(a.platform), note: a.name, repeat: "none", source: "ads" }));
  for (const e of rows) {
    const base = { id: e.id, amount: e.amountCents, category: e.category, storeId: e.storeId, vendor: e.vendor, note: e.note, repeat: e.repeat };
    if (e.repeat === "none") {
      if (e.spentOn >= fromS && e.spentOn < toS) out.push({ ...base, date: e.spentOn });
      continue;
    }
    const start = parseYMD(e.spentOn);
    if (!start) continue;
    const end = e.endsOn ?? "9999-12-31";
    for (let i = 0; i < 600; i++) {
      const y = start.y + Math.floor((start.m - 1 + i) / 12);
      const m = ((start.m - 1 + i) % 12) + 1;
      const date = formatYMD({ y, m, d: Math.min(start.d, daysInMonth(y, m)) });
      if (date >= toS || date > end) break;
      if (date >= fromS) out.push({ ...base, date });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Which expenses count for a store filter: all of them for "All stores", otherwise only those tied to the selected stores. */
export function scopeExpenses(hits: ExpenseHit[], filter: StoreFilter, storeIds: string[]) {
  if (filter.kind === "all") return { included: hits, sharedExcluded: 0 };
  const included = hits.filter((h) => h.storeId && storeIds.includes(h.storeId));
  const sharedExcluded = hits.filter((h) => !h.storeId).reduce((a, h) => a + h.amount, 0);
  return { included, sharedExcluded };
}

export async function financeSummary(userId: string, storeIds: string[], filter: StoreFilter, range: DateRange) {
  const endL = addDays(range.startLocal, range.days);
  const [t, hits, extra] = await Promise.all([
    totals(userId, storeIds, range.start, range.end),
    expensesBetween(userId, range.startLocal, endL),
    storeIds.length
      ? db.execute(sql`
          select coalesce(sum(subtotal_cents), 0) as gross, coalesce(sum(discount_cents), 0) as discounts,
                 coalesce(sum(shipping_cents), 0) as shipping, coalesce(sum(tax_cents), 0) as tax,
                 count(*) filter (where fees_cents is null) as no_fees
          from ${schema.orders}
          where user_id = ${userId} and store_id in ${storeIds} and fulfillment_status <> 'cancelled'
            and placed_at >= ${range.start.toISOString()} and placed_at < ${range.end.toISOString()}`)
      : Promise.resolve({ rows: [{ gross: 0, discounts: 0, shipping: 0, tax: 0, no_fees: 0 }] }),
  ]);
  const { included, sharedExcluded } = scopeExpenses(hits, filter, storeIds);
  const byCategory = new Map<string, number>();
  for (const h of included) byCategory.set(h.category, (byCategory.get(h.category) ?? 0) + h.amount);
  const expenseTotal = included.reduce((a, h) => a + h.amount, 0);
  const r = extra.rows[0];
  const grossProfit = t.revenue - t.refunds - t.fees - t.cogs;
  return {
    gross: Number(r.gross),
    discounts: Number(r.discounts),
    shipping: Number(r.shipping),
    tax: Number(r.tax),
    ordersWithoutFees: Number(r.no_fees),
    ...t,
    grossProfit,
    expenses: expenseTotal,
    byCategory: EXPENSE_CATEGORIES.map((c) => ({ ...c, amount: byCategory.get(c.value) ?? 0 })).filter((c) => c.amount > 0),
    adSpend: byCategory.get("ad_spend") ?? 0,
    netProfit: grossProfit - expenseTotal,
    sharedExcluded,
    hits: included,
  };
}

/** Bucket key matching bucketKeys(): 'YYYY-MM-DD 00' for day/week/month. */
export function expenseBucket(date: string, g: Granularity) {
  const d = parseYMD(date)!;
  let k = d;
  if (g === "week") {
    const dow = (new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay() + 6) % 7;
    k = addDays(d, -dow);
  } else if (g === "month") k = { y: d.y, m: d.m, d: 1 };
  return `${formatYMD(k)} 00`;
}
