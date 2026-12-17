import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { formatMoney } from "@/lib/analytics";
import { localYMD, resolveRange } from "@/lib/dates";
import { postToChannel, sendDM } from "@/lib/discord-bot";
import { env } from "@/lib/env";
import { financeSummary } from "@/lib/finance";

export const METRICS = [
  { id: "profit", label: "Net profit", hint: "After product costs, fees, refunds and expenses", money: true },
  { id: "revenue", label: "Revenue", hint: "Sales minus refunds", money: true },
  { id: "orders", label: "Orders", hint: "Orders placed", money: false },
] as const;
export type Metric = (typeof METRICS)[number]["id"];

export const monthKey = (tz: string, d = new Date()) => {
  const { y, m } = localYMD(d, tz);
  return `${y}-${String(m).padStart(2, "0")}`;
};
export const monthLabel = (key: string) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
export const fmtGoal = (metric: string, v: number) => (metric === "orders" ? v.toLocaleString("en-US") : formatMoney(v));

/** This month's values so far, plus how far through the month we are. */
export async function monthToDate(userId: string, storeIds: string[], tz: string) {
  const range = resolveRange("this_month", tz);
  const today = localYMD(new Date(), tz);
  const daysInMonth = new Date(Date.UTC(today.y, today.m, 0)).getUTCDate();
  const f = await financeSummary(userId, storeIds, { kind: "all" }, range);
  return {
    values: { profit: f.netProfit, revenue: f.revenue - f.refunds, orders: f.orders } as Record<Metric, number>,
    day: today.d,
    daysInMonth,
  };
}

export async function currentGoals(userId: string, tz: string) {
  return db.select().from(schema.goals).where(and(eq(schema.goals.userId, userId), eq(schema.goals.month, monthKey(tz))));
}

export async function goalHistory(userId: string) {
  return db.select().from(schema.goals).where(eq(schema.goals.userId, userId)).orderBy(desc(schema.goals.month)).limit(36);
}

/** Months in a row (ending this month or last) with at least one goal hit. */
export function streak(history: { month: string; achievedAt: Date | null }[], tz: string) {
  const hit = new Set(history.filter((g) => g.achievedAt).map((g) => g.month));
  const now = new Date();
  let cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 15));
  if (!hit.has(monthKey(tz, cursor))) cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - 1, 15));
  let n = 0;
  while (hit.has(monthKey(tz, cursor))) {
    n++;
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - 1, 15));
  }
  return n;
}

/**
 * Marks goals reached this month and tells the member. Uses real stores only, so a win
 * posted to the server is always backed by real sales.
 */
export async function checkGoals(user: { id: string; discordId: string | null; timezone: string }, realStoreIds: string[], publicPost: boolean) {
  if (!realStoreIds.length) return 0;
  const open = await db
    .select()
    .from(schema.goals)
    .where(and(eq(schema.goals.userId, user.id), eq(schema.goals.month, monthKey(user.timezone)), isNull(schema.goals.achievedAt)));
  if (!open.length) return 0;
  const { values } = await monthToDate(user.id, realStoreIds, user.timezone);
  let hits = 0;
  for (const g of open) {
    const v = values[g.metric as Metric] ?? 0;
    if (v < g.target) continue;
    const [won] = await db
      .update(schema.goals)
      .set({ achievedAt: new Date() })
      .where(and(eq(schema.goals.id, g.id), isNull(schema.goals.achievedAt)))
      .returning({ id: schema.goals.id });
    if (!won) continue;
    hits++;
    const label = METRICS.find((m) => m.id === g.metric)?.label ?? g.metric;
    await logActivity(user.id, "goal", `Goal hit: ${label} ${fmtGoal(g.metric, g.target)} for ${monthLabel(g.month)}`);
    if (user.discordId) {
      await sendDM(user.discordId, `🎯 Goal hit! Your ${label.toLowerCase()} reached **${fmtGoal(g.metric, v)}** this month, past your goal of ${fmtGoal(g.metric, g.target)}.${publicPost ? " We shared it in #wins-and-milestones." : ""}`);
      if (publicPost) {
        const what = g.metric === "orders" ? `${fmtGoal(g.metric, g.target)} orders` : `${fmtGoal(g.metric, g.target)} in ${label.toLowerCase()}`;
        await postToChannel(env().DISCORD_WINS_CHANNEL_ID, `🎯 <@${user.discordId}> just hit their monthly goal: ${what} for ${monthLabel(g.month)}. Verified by Echelon from real store data.`, [], user.discordId);
      }
    }
  }
  return hits;
}
