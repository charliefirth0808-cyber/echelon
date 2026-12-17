import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { formatMoney, totals } from "@/lib/analytics";
import { resolveRange } from "@/lib/dates";
import { EMERALD, type Embed } from "@/lib/discord-bot";
import { env } from "@/lib/env";
import { currentGoals, fmtGoal, METRICS, monthToDate } from "./goals";
import { productStats, restockRows } from "./stats";

export interface BriefAction {
  tone: "urgent" | "good" | "fix" | "info";
  text: string;
  href: string;
}

const change = (a: number, b: number) => (b ? (a - b) / Math.abs(b) : null);

/** The morning summary: yesterday vs the same day last week, this month vs goals, and what to do today. */
export async function buildBrief(userId: string, storeIds: string[], tz: string) {
  const y = resolveRange("yesterday", tz);
  const weekAgoStart = new Date(y.start.getTime() - 7 * 86400_000);
  const weekAgoEnd = new Date(y.end.getTime() - 7 * 86400_000);
  const [yt, wt, stats, mtd, goals] = await Promise.all([
    totals(userId, storeIds, y.start, y.end),
    totals(userId, storeIds, weekAgoStart, weekAgoEnd),
    productStats(userId, storeIds),
    monthToDate(userId, storeIds, tz),
    currentGoals(userId, tz),
  ]);
  const restock = await restockRows(userId, stats);

  const { rows: top } = storeIds.length
    ? await db.execute(sql`
        select max(l.title) as title, sum(l.quantity) as units, sum(l.quantity * l.unit_price_cents) as rev
        from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
        where o.user_id = ${userId} and o.store_id in ${storeIds} and o.fulfillment_status <> 'cancelled'
          and o.placed_at >= ${y.start.toISOString()} and o.placed_at < ${y.end.toISOString()}
        group by coalesce(l.product_id::text, l.title) order by rev desc limit 1`)
    : { rows: [] };

  const broken = storeIds.length
    ? await db
        .select({ name: schema.stores.name })
        .from(schema.stores)
        .where(and(eq(schema.stores.userId, userId), inArray(schema.stores.id, storeIds), eq(schema.stores.status, "error")))
    : [];

  const actions: BriefAction[] = [];
  for (const s of broken) actions.push({ tone: "urgent", text: `${s.name} stopped syncing. Reconnect it so your numbers stay right.`, href: "/stores" });
  for (const r of restock.filter((r) => r.status === "now").slice(0, 2)) {
    actions.push({ tone: "urgent", text: `Reorder ${r.title} today: about ${Math.floor(r.daysLeft ?? 0)} days of stock left and a ${r.leadTimeDays}-day lead time.`, href: "/restock" });
  }
  const losing = stats.filter((s) => s.verdict === "kill" && s.margin != null && s.margin < 0).sort((a, b) => a.profit30 - b.profit30)[0];
  if (losing) actions.push({ tone: "fix", text: `${losing.title} lost ${formatMoney(-losing.profit30)} in 30 days. Raise the price or stop selling it.`, href: "/scorecard?v=kill" });
  const fix = stats.filter((s) => s.verdict === "fix").sort((a, b) => b.revenue30 - a.revenue30)[0];
  if (fix) actions.push({ tone: "fix", text: `Fix ${fix.title}: ${fix.reasons[0]?.toLowerCase() ?? "check it"}.`, href: "/scorecard?v=fix" });
  const scale = stats.filter((s) => s.verdict === "scale").sort((a, b) => b.profit30 - a.profit30)[0];
  if (scale) actions.push({ tone: "good", text: `${scale.title} is a winner (${scale.reasons[0]?.toLowerCase()}). Put more budget behind it.`, href: "/scorecard?v=scale" });

  const goalLines = goals.map((g) => {
    const m = METRICS.find((x) => x.id === g.metric)!;
    const v = mtd.values[m.id];
    const left = Math.max(0, mtd.daysInMonth - mtd.day + 1);
    const projected = v / (mtd.day / mtd.daysInMonth);
    const onPace = projected >= g.target;
    if (!g.achievedAt && !onPace) {
      actions.push({ tone: "info", text: `You're behind on your ${m.label.toLowerCase()} goal: aim for ${fmtGoal(m.id, Math.ceil((g.target - v) / left))} a day to hit ${fmtGoal(m.id, g.target)}.`, href: "/goals" });
    }
    return { label: m.label, value: fmtGoal(m.id, v), target: fmtGoal(m.id, g.target), progress: Math.min(1, Math.max(0, v / g.target)), done: Boolean(g.achievedAt), onPace };
  });
  const needCost = stats.filter((s) => s.verdict === "needs_cost").length;
  if (needCost) actions.push({ tone: "info", text: `Add costs for ${needCost} product${needCost === 1 ? "" : "s"} to see real profit.`, href: "/products?cost=missing" });

  return {
    date: y.start,
    yesterday: yt,
    lastWeek: wt,
    revenueChange: change(yt.revenue, wt.revenue),
    profitChange: change(yt.profit, wt.profit),
    ordersChange: change(yt.orders, wt.orders),
    topProduct: top[0] ? { title: String(top[0].title), units: Number(top[0].units), revenue: Number(top[0].rev) } : null,
    counts: {
      scale: stats.filter((s) => s.verdict === "scale").length,
      fix: stats.filter((s) => s.verdict === "fix").length,
      kill: stats.filter((s) => s.verdict === "kill").length,
      reorder: restock.filter((r) => r.status === "now" || r.status === "soon").length,
    },
    goals: goalLines,
    actions: actions.slice(0, 3),
    moreActions: Math.max(0, actions.length - 3),
  };
}

export type Brief = Awaited<ReturnType<typeof buildBrief>>;

const arrow = (c: number | null) => (c == null ? "" : ` (${c >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(c * 100))}% vs last week)`);

export function briefEmbed(b: Brief, tz: string): Embed {
  const day = b.date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: tz });
  const fields = [
    { name: "Revenue", value: `${formatMoney(b.yesterday.revenue)}${arrow(b.revenueChange)}`, inline: true },
    { name: "Profit", value: `${formatMoney(b.yesterday.profit)}${arrow(b.profitChange)}`, inline: true },
    { name: "Orders", value: `${b.yesterday.orders}${arrow(b.ordersChange)}`, inline: true },
  ];
  if (b.topProduct) fields.push({ name: "Top product", value: `${b.topProduct.title} (${b.topProduct.units} sold)`, inline: false });
  for (const g of b.goals) fields.push({ name: `Goal: ${g.label}`, value: g.done ? `🎯 Hit! ${g.value}` : `${g.value} of ${g.target}${g.onPace ? " · on pace" : " · behind"}`, inline: true });
  const icon = { urgent: "🔴", fix: "🟠", good: "🟢", info: "🔵" } as const;
  return {
    title: `☀️ Your Echelon brief for ${day}`,
    color: EMERALD,
    fields,
    description: b.actions.length
      ? `**Today:**\n${b.actions.map((a) => `${icon[a.tone]} ${a.text}`).join("\n")}\n\n[Open your brief](${env().APP_URL}/brief)`
      : `Nothing needs you today. [Open your brief](${env().APP_URL}/brief)`,
    footer: { text: "Echelon daily brief · turn it off in Settings" },
  };
}
