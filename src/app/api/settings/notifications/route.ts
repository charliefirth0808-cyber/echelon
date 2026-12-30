import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/same-origin";

const FIELDS = ["lowStock", "refundSpike", "storeIssues", "salesDrop", "weeklyReport", "milestones", "milestonesPublic", "dailyBrief", "goalsPublic", "adAlerts", "lateOrders"] as const;

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  const form = await req.formData();
  const v = Object.fromEntries(FIELDS.map((f) => [f, form.get(f) === "on"])) as Record<(typeof FIELDS)[number], boolean>;
  if (!v.milestones) v.milestonesPublic = false;
  await db
    .insert(schema.notificationSettings)
    .values({ userId: user.id, ...v })
    .onConflictDoUpdate({ target: schema.notificationSettings.userId, set: { ...v, updatedAt: new Date() } });
  return NextResponse.redirect(new URL("/settings?notifications=saved#notifications", req.url), 303);
}
