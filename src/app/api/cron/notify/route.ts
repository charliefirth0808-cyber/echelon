import { and, eq, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { hasEntitlement } from "@/lib/billing/access";
import { sendDM } from "@/lib/discord-bot";
import { billingEnabled, env } from "@/lib/env";
import { awardMilestones, getSettings, sendAlerts, weeklyReport } from "@/lib/notify";
import { briefEmbed, buildBrief } from "@/lib/insights/brief";
import { checkGoals } from "@/lib/insights/goals";

export const maxDuration = 300;

// Daily: Discord alerts, milestone roles, goal wins and the morning brief. Mondays: the weekly report too.
export async function GET(req: Request) {
  const secret = env().CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });
  const force = new URL(req.url).searchParams.get("weekly") === "1";
  const isMonday = new Date().getUTCDay() === 1 || force;
  const members = await db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name, discordId: schema.users.discordId, timezone: schema.users.timezone })
    .from(schema.users)
    .where(isNotNull(schema.users.discordId));
  const started = Date.now();
  const stats = { members: members.length, alerts: 0, reports: 0, milestones: 0, briefs: 0, goals: 0 };
  for (const u of members) {
    if (Date.now() - started > 250_000) break;
    if (billingEnabled() && !(await hasEntitlement(u, "commerce"))) continue;
    const s = await getSettings(u.id);
    try {
      stats.alerts += await sendAlerts(u, s);
      if (isMonday && s.weeklyReport) {
        const embed = await weeklyReport(u);
        const key = `weekly:${new Date().toISOString().slice(0, 10)}`;
        const [seen] = await db.select().from(schema.alertsSent).where(and(eq(schema.alertsSent.userId, u.id), eq(schema.alertsSent.key, key)));
        if (embed && !seen && (await sendDM(u.discordId!, "Your Echelon weekly report:", [embed]))) {
          await db.insert(schema.alertsSent).values({ userId: u.id, key }).onConflictDoNothing();
          stats.reports++;
        }
      }
      if (s.milestones) stats.milestones += (await awardMilestones(u, s.milestonesPublic)).length;
      const realIds = (await db.select({ id: schema.stores.id }).from(schema.stores).where(and(eq(schema.stores.userId, u.id), eq(schema.stores.isDemo, false)))).map((r) => r.id);
      stats.goals += await checkGoals(u, realIds, s.goalsPublic);
      if (s.dailyBrief && realIds.length) {
        const key = `brief:${new Date().toISOString().slice(0, 10)}`;
        const [seen] = await db.select().from(schema.alertsSent).where(and(eq(schema.alertsSent.userId, u.id), eq(schema.alertsSent.key, key)));
        if (!seen && (await sendDM(u.discordId!, "", [briefEmbed(await buildBrief(u.id, realIds, u.timezone), u.timezone)]))) {
          await db.insert(schema.alertsSent).values({ userId: u.id, key }).onConflictDoNothing();
          stats.briefs++;
        }
      }
    } catch {
      // One member's failure never stops the rest.
    }
  }
  return NextResponse.json(stats);
}
