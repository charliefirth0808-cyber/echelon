import "server-only";
import { totals } from "@/lib/analytics";
import { addDays, formatYMD, localYMD } from "@/lib/dates";
import { expensesBetween } from "@/lib/finance";
import type { ProductStat, RestockRow } from "./stats";

export interface CashPoint {
  key: string; // YYYY-MM-DD
  label: string;
  cash: number;
  events: string[];
}

/**
 * Next 30 days of cash, assuming the last 30 days of sales repeat:
 * money in = sales − refunds − fees; money out = supplier cost for products you don't stock
 * (paid per order), planned reorders for products you do stock, and expenses you've entered.
 */
export async function cashForecast(userId: string, storeIds: string[], stats: ProductStat[], restock: RestockRow[], cashOnHand: number, tz: string) {
  const now = new Date();
  const t = await totals(userId, storeIds, new Date(now.getTime() - 30 * 86400_000), now);
  const dropshipCogs = stats.filter((s) => s.inventory == null).reduce((a, s) => a + s.cogs30, 0);
  const inPerDay = (t.revenue - t.refunds - t.fees) / 30;
  const outPerDay = dropshipCogs / 30;

  const today = localYMD(now, tz);
  const hits = await expensesBetween(userId, today, addDays(today, 31));
  const expByDay = new Map<string, { amount: number; names: string[] }>();
  for (const h of hits) {
    const e = expByDay.get(h.date) ?? { amount: 0, names: [] };
    e.amount += h.amount;
    e.names.push(h.vendor || h.note || "Expense");
    expByDay.set(h.date, e);
  }
  const reorderByDay = new Map<string, { amount: number; names: string[] }>();
  for (const r of restock) {
    if (!r.reorderBy || !r.suggestCost || r.status === "no_sales") continue;
    const k = formatYMD(localYMD(r.reorderBy, tz));
    const e = reorderByDay.get(k) ?? { amount: 0, names: [] };
    e.amount += r.suggestCost;
    e.names.push(`Reorder ${r.title}`);
    reorderByDay.set(k, e);
  }

  let cash = cashOnHand;
  const points: CashPoint[] = [];
  let lowest = { cash, key: formatYMD(today) };
  let reorderTotal = 0;
  let expenseTotal = 0;
  for (let i = 0; i <= 30; i++) {
    const day = addDays(today, i);
    const key = formatYMD(day);
    const events: string[] = [];
    if (i > 0) cash += inPerDay - outPerDay;
    const ex = expByDay.get(key);
    if (ex) {
      cash -= ex.amount;
      expenseTotal += ex.amount;
      events.push(...ex.names);
    }
    const ro = reorderByDay.get(key);
    if (ro) {
      cash -= ro.amount;
      reorderTotal += ro.amount;
      events.push(...ro.names);
    }
    points.push({ key, label: new Date(Date.UTC(day.y, day.m - 1, day.d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }), cash: Math.round(cash), events });
    if (cash < lowest.cash) lowest = { cash, key };
  }
  return {
    points,
    inPerDay,
    outPerDay,
    reorderTotal,
    expenseTotal,
    endCash: Math.round(cash),
    lowest: { cash: Math.round(lowest.cash), key: lowest.key },
    goesNegative: points.find((p) => p.cash < 0) ?? null,
    hasSales: t.orders > 0,
  };
}
