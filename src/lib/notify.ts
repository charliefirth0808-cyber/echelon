import "server-only";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { formatMoney, totals } from "@/lib/analytics";
import { addDays, formatYMD, localYMD, resolveRange } from "@/lib/dates";
import { addRole, AMBER, EMERALD, ensureRole, postToChannel, RED, sendDM, type Embed } from "@/lib/discord-bot";
import { env } from "@/lib/env";
import { financeSummary } from "@/lib/finance";
import { loadAds } from "@/lib/ads/store";
import { DEFAULT_LATE_DAYS, lateOrders } from "@/lib/fulfillment";

type Settings = typeof schema.notificationSettings.$inferSelect;
export const DEFAULT_SETTINGS = { lowStock: true, refundSpike: true, storeIssues: true, salesDrop: true, weeklyReport: true, milestones: false, milestonesPublic: false, dailyBrief: false, goalsPublic: false, adAlerts: true, lateOrders: true };
const APP = () => env().APP_URL;

export async function getSettings(userId: string): Promise<Omit<Settings, "userId" | "updatedAt">> {
  const [row] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.userId, userId));
  return row ?? DEFAULT_SETTINGS;
}

/** Real (non-demo) stores only: alerts and milestones never use sample data. */
async function realStores(userId: string) {
  return db
    .select({ id: schema.stores.id, name: schema.stores.name, platform: schema.stores.platform, status: schema.stores.status, lastError: schema.stores.lastError })
    .from(schema.stores)
    .where(and(eq(schema.stores.userId, userId), eq(schema.stores.isDemo, false)));
}

async function recentlySent(userId: string, keys: string[], days: number) {
  if (!keys.length) return new Set<string>();
  const rows = await db
    .select({ key: schema.alertsSent.key })
    .from(schema.alertsSent)
    .where(and(eq(schema.alertsSent.userId, userId), inArray(schema.alertsSent.key, keys), gt(schema.alertsSent.sentAt, new Date(Date.now() - days * 86400_000))));
  return new Set(rows.map((r) => r.key));
}
async function markSent(userId: string, keys: string[]) {
  if (!keys.length) return;
  await db
    .insert(schema.alertsSent)
    .values(keys.map((key) => ({ userId, key })))
    .onConflictDoUpdate({ target: [schema.alertsSent.userId, schema.alertsSent.key], set: { sentAt: new Date() } });
}

interface Alert {
  key: string;
  days: number; // don't repeat within this many days
  embed: Embed;
}

export async function buildAlerts(userId: string, s: Awaited<ReturnType<typeof getSettings>>, tz = "UTC"): Promise<Alert[]> {
  const stores = await realStores(userId);
  const out: Alert[] = [];

  // Ads don't need a connected store: their numbers come from an ad account or from typing.
  if (s.adAlerts) {
    const { ads } = await loadAds(userId, tz, "7d");
    for (const a of ads.filter((x) => !x.stopped && x.judgement.verdict === "kill").slice(0, 5)) {
      out.push({
        key: `ad:${a.id}:kill`,
        days: 7,
        embed: { title: `🛑 Ad below break-even: ${a.name}`, description: `${a.judgement.reasons.join(". ")}. Last 7 days. [Open the Ad Tracker](${APP()}/keep-or-kill/${a.id})`, color: RED },
      });
    }
  }
  if (!stores.length) return out;
  const ids = stores.map((x) => x.id);

  if (s.adAlerts) {
    const y = resolveRange("yesterday", tz);
    const f = await financeSummary(userId, ids, { kind: "all" }, y);
    if (f.orders > 0 && f.netProfit < 0) {
      out.push({
        key: `loss:${formatYMD(y.startLocal)}`,
        days: 2,
        embed: {
          title: "📉 Yesterday ended at a loss",
          description: `${formatMoney(f.revenue)} in revenue left ${formatMoney(f.netProfit)} after product costs, fees, ad spend and expenses. See where it went in [Finances](${APP()}/finances?range=7d).`,
          color: AMBER,
        },
      });
    }
  }

  if (s.lateOrders) {
    const late = await lateOrders(userId, ids, DEFAULT_LATE_DAYS, 1);
    if (late.total > 0) {
      out.push({
        // The count is in the key, so a growing pile is flagged again and a steady one isn't.
        key: `late:${late.total}`,
        days: 3,
        embed: {
          title: `🚚 ${late.total} paid order${late.total === 1 ? " is" : "s are"} waiting to ship`,
          description: `The oldest has waited ${late.rows[0].waiting} days. [See them all](${APP()}/fulfillment).`,
          color: AMBER,
        },
      });
    }
  }

  if (s.storeIssues) {
    for (const st of stores.filter((x) => ["needs_reauth", "error", "disconnected"].includes(x.status))) {
      out.push({
        key: `store:${st.id}:${st.status}`,
        days: 3,
        embed: {
          title: `⚠️ ${st.name} needs attention`,
          description: `${st.status === "needs_reauth" || st.status === "disconnected" ? "It's no longer syncing. Reconnect it" : "Its last sync failed. Try Sync now"} in [Connected Stores](${APP()}/stores).${st.lastError ? `\n> ${st.lastError.slice(0, 180)}` : ""}`,
          color: RED,
        },
      });
    }
  }

  if (s.lowStock) {
    const { rows } = await db.execute(sql`
      select p.id, p.title, p.inventory, s.name as store, coalesce(v.units30, 0) as units30
      from ${schema.products} p join ${schema.stores} s on s.id = p.store_id
      left join lateral (
        select sum(l.quantity) as units30 from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
        where l.product_id = p.id and o.fulfillment_status <> 'cancelled' and o.placed_at >= now() - interval '30 days'
      ) v on true
      where p.store_id in ${ids} and p.inventory is not null and p.status = 'active' and coalesce(v.units30, 0) > 0
        and (p.inventory <= 5 or p.inventory / (v.units30 / 30.0) < 7)
      order by p.inventory asc limit 10`);
    for (const r of rows) {
      const out0 = Number(r.inventory) <= 0;
      const days = Number(r.units30) > 0 ? Math.floor(Number(r.inventory) / (Number(r.units30) / 30)) : null;
      out.push({
        key: `stock:${r.id}:${out0 ? "out" : "low"}`,
        days: 7,
        embed: {
          title: out0 ? `🚫 Out of stock: ${r.title}` : `📦 Running low: ${r.title}`,
          description: out0
            ? `${r.store} · sold ${r.units30} in the last 30 days. Restock to keep the sales coming.`
            : `${r.store} · ${r.inventory} left, about ${days} day${days === 1 ? "" : "s"} at your current pace.`,
          color: out0 ? RED : AMBER,
        },
      });
    }
  }

  if (s.refundSpike) {
    const now = new Date();
    const wk = await totals(userId, ids, new Date(now.getTime() - 7 * 86400_000), now);
    const base = await totals(userId, ids, new Date(now.getTime() - 35 * 86400_000), new Date(now.getTime() - 7 * 86400_000));
    const r7 = wk.revenue ? wk.refunds / wk.revenue : 0;
    const r28 = base.revenue ? base.refunds / base.revenue : 0;
    if (wk.refunds >= 5000 && r7 > Math.max(r28 * 2, r28 + 0.05)) {
      out.push({
        key: "refunds:spike",
        days: 7,
        embed: {
          title: "↩️ Refunds are up",
          description: `${(r7 * 100).toFixed(1)}% of revenue was refunded in the last 7 days (${formatMoney(wk.refunds)}), compared with ${(r28 * 100).toFixed(1)}% over the 4 weeks before. Check [recent refunded orders](${APP()}/orders?status=refunded&range=7d).`,
          color: AMBER,
        },
      });
    }
  }

  if (s.salesDrop) {
    const { rows } = await db.execute(sql`
      select coalesce(l.product_id::text, l.title) as k, max(l.title) as title,
             sum(l.quantity * l.unit_price_cents) filter (where o.placed_at < now() - interval '7 days') as base,
             coalesce(sum(l.quantity * l.unit_price_cents) filter (where o.placed_at >= now() - interval '7 days'), 0) as week
      from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
      where o.store_id in ${ids} and o.fulfillment_status <> 'cancelled' and o.placed_at >= now() - interval '35 days'
      group by 1 order by base desc nulls last limit 1`);
    const top = rows[0];
    if (top) {
      const avg = Number(top.base ?? 0) / 4;
      const week = Number(top.week);
      if (avg >= 10000 && week < avg * 0.5) {
        out.push({
          key: `drop:${top.k}`,
          days: 7,
          embed: {
            title: `📉 Your best seller slowed down: ${top.title}`,
            description: `${formatMoney(week)} in the last 7 days, against a usual ${formatMoney(avg)} a week. Worth checking its ads, stock and listing.`,
            color: AMBER,
          },
        });
      }
    }
  }
  return out;
}

/** Last full Monday–Sunday week in the member's time zone. */
function lastWeek(tz: string) {
  const today = localYMD(new Date(), tz);
  const dow = (new Date(Date.UTC(today.y, today.m - 1, today.d)).getUTCDay() + 6) % 7;
  const monday = addDays(today, -dow - 7);
  return resolveRange("custom", tz, new Date(), { from: formatYMD(monday), to: formatYMD(addDays(monday, 6)) });
}

export async function weeklyReport(user: { id: string; timezone: string }): Promise<Embed | null> {
  const stores = await realStores(user.id);
  if (!stores.length) return null;
  const ids = stores.map((s) => s.id);
  const range = lastWeek(user.timezone);
  const f = await financeSummary(user.id, ids, { kind: "all" }, range);
  const prev = await totals(user.id, ids, range.prevStart, range.prevEnd);
  const ch = (a: number, b: number) => (b ? `${a >= b ? "▲" : "▼"} ${Math.abs(((a - b) / Math.abs(b)) * 100).toFixed(0)}%` : "new");
  const { rows } = await db.execute(sql`
    select max(l.title) as title, sum(l.quantity) as units from ${schema.orderLines} l join ${schema.orders} o on o.id = l.order_id
    where o.store_id in ${ids} and o.fulfillment_status <> 'cancelled' and o.placed_at >= ${range.start.toISOString()} and o.placed_at < ${range.end.toISOString()}
    group by coalesce(l.product_id::text, l.title) order by sum(l.quantity * l.unit_price_cents) desc limit 1`);
  return {
    title: `📊 Your week: ${range.label}`,
    color: EMERALD,
    fields: [
      { name: "Revenue", value: `${formatMoney(f.revenue)} (${ch(f.revenue, prev.revenue)})`, inline: true },
      { name: "Orders", value: `${f.orders} (${ch(f.orders, prev.orders)})`, inline: true },
      { name: "Net profit", value: formatMoney(f.netProfit), inline: true },
      { name: "Refunds", value: formatMoney(f.refunds), inline: true },
      { name: "Expenses entered", value: formatMoney(f.expenses), inline: true },
      { name: "Top product", value: rows[0] ? `${rows[0].title} (${rows[0].units} sold)` : "No sales", inline: true },
    ],
    description: `[Open your dashboard](${APP()}/dashboard)`,
    footer: { text: "Echelon weekly report · change it in Settings" },
  };
}

export const MILESTONES = [
  { id: "first_sale", role: "First Sale", color: 0x34d399, text: "made their first sale" },
  { id: "orders_100", role: "100 Orders", color: 0x10b981, text: "passed 100 orders" },
  { id: "orders_1000", role: "1,000 Orders", color: 0x059669, text: "passed 1,000 orders" },
  { id: "month_1k", role: "$1K Month", color: 0xfbbf24, text: "had a $1,000 month" },
  { id: "month_5k", role: "$5K Month", color: 0xf59e0b, text: "had a $5,000 month" },
  { id: "month_10k", role: "$10K Month", color: 0xd97706, text: "had a $10,000 month" },
] as const;

/** Milestones reached from real store data (never demo). */
export async function reachedMilestones(userId: string, tz: string): Promise<Set<string>> {
  const stores = await realStores(userId);
  const got = new Set<string>();
  if (!stores.length) return got;
  const ids = stores.map((s) => s.id);
  const { rows } = await db.execute(sql`
    select count(*) as n from ${schema.orders} where store_id in ${ids} and fulfillment_status <> 'cancelled' and payment_status not in ('refunded', 'voided', 'pending')`);
  const n = Number(rows[0].n);
  if (n >= 1) got.add("first_sale");
  if (n >= 100) got.add("orders_100");
  if (n >= 1000) got.add("orders_1000");
  const { rows: months } = await db.execute(sql`
    select max(m.rev) as best from (
      select date_trunc('month', placed_at at time zone ${tz}) as mon, sum(subtotal_cents - discount_cents + shipping_cents - refunded_cents) as rev
      from ${schema.orders} where store_id in ${ids} and fulfillment_status <> 'cancelled' group by 1
    ) m`);
  const best = Number(months[0].best ?? 0);
  if (best >= 100_000) got.add("month_1k");
  if (best >= 500_000) got.add("month_5k");
  if (best >= 1_000_000) got.add("month_10k");
  return got;
}

export async function awardMilestones(user: { id: string; name: string | null; discordId: string | null; timezone: string }, publicPost: boolean) {
  if (!user.discordId) return [];
  const reached = await reachedMilestones(user.id, user.timezone);
  const done = new Set(
    (await db.select({ m: schema.milestonesAwarded.milestone }).from(schema.milestonesAwarded).where(eq(schema.milestonesAwarded.userId, user.id))).map((r) => r.m),
  );
  const fresh = MILESTONES.filter((m) => reached.has(m.id) && !done.has(m.id));
  for (const m of fresh) {
    const roleId = await ensureRole(m.role, m.color);
    if (roleId) await addRole(user.discordId, roleId, `Echelon milestone: ${m.role}`);
    await db.insert(schema.milestonesAwarded).values({ userId: user.id, milestone: m.id }).onConflictDoNothing();
    await logActivity(user.id, "milestone", `Milestone reached: ${m.role}`);
  }
  if (fresh.length) {
    const top = fresh[fresh.length - 1];
    const names = fresh.map((m) => `**${m.role}**`).join(", ");
    if (publicPost) {
      await postToChannel(env().DISCORD_WINS_CHANNEL_ID, `🎉 <@${user.discordId}> just ${top.text}! New role${fresh.length > 1 ? "s" : ""}: ${names}. Verified by Echelon from real store data.`, [], user.discordId);
    }
    await sendDM(user.discordId, `🎉 Congrats! You earned ${names} in the Echelon server.${publicPost ? " We shared it in #wins-and-milestones." : ""}`);
  }
  return fresh.map((m) => m.id);
}

export async function sendAlerts(user: { id: string; discordId: string | null; timezone?: string }, settings: Awaited<ReturnType<typeof getSettings>>) {
  if (!user.discordId) return 0;
  const alerts = await buildAlerts(user.id, settings, user.timezone);
  if (!alerts.length) return 0;
  const recent = await recentlySent(user.id, alerts.map((a) => a.key), Math.max(...alerts.map((a) => a.days)));
  // Each alert has its own quiet period.
  const keep: Alert[] = [];
  for (const a of alerts) {
    if (!recent.has(a.key)) keep.push(a);
    else {
      const still = await recentlySent(user.id, [a.key], a.days);
      if (!still.size) keep.push(a);
    }
  }
  if (!keep.length) return 0;
  const ok = await sendDM(user.discordId, "Heads up from Echelon:", keep.slice(0, 10).map((a) => a.embed));
  if (ok) await markSent(user.id, keep.map((a) => a.key));
  return ok ? keep.length : 0;
}
