import { and, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { entitlementsOf, getSubscription, userEntitlements } from "@/lib/billing/access";
import { planById } from "@/lib/billing/plans";
import { applyRoleChanges } from "@/lib/billing/roles";
import { env } from "@/lib/env";

// Runs daily (vercel.json). Access already ends on time by itself; this removes the
// Discord roles of giveaways that have ended and records it once per grant.
export async function GET(req: Request) {
  const secret = env().CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const now = new Date();
  const ended = await db
    .select()
    .from(schema.accessGrants)
    .where(and(isNotNull(schema.accessGrants.endsAt), lte(schema.accessGrants.endsAt, now), isNull(schema.accessGrants.revokedAt), isNull(schema.accessGrants.expiryProcessedAt)))
    .limit(500);

  let processed = 0;
  for (const g of ended) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.email, g.email), columns: { id: true, email: true } });
    if (user) {
      const { ents: after } = await userEntitlements(user);
      // What this grant gave, on top of everything still active.
      const before = new Set([...after, ...(planById(g.plan)?.grants ?? [])]);
      await applyRoleChanges(user.id, before, after);
      const sub = await getSubscription(user.id);
      if (entitlementsOf(sub).size === 0 && after.size === 0) {
        await logActivity(user.id, "grant.ended", `Free ${planById(g.plan)?.name ?? ""} access ended`);
      }
    }
    await db.update(schema.accessGrants).set({ expiryProcessedAt: now }).where(eq(schema.accessGrants.id, g.id));
    processed++;
  }
  return NextResponse.json({ processed });
}
