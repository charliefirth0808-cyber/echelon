"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { getSettings } from "@/lib/notify";
import { METRICS, monthKey } from "@/lib/insights/goals";

export async function saveGoal(form: FormData) {
  const user = await requireUser();
  await requirePaidAccess();
  const metric = String(form.get("metric") ?? "");
  if (!METRICS.some((m) => m.id === metric)) return;
  const month = monthKey(user.timezone);
  const raw = String(form.get("target") ?? "").replace(/[$,\s]/g, "");
  if (raw === "") {
    await db.delete(schema.goals).where(and(eq(schema.goals.userId, user.id), eq(schema.goals.month, month), eq(schema.goals.metric, metric)));
    revalidatePath("/goals");
    return;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 100_000_000) return;
  const target = metric === "orders" ? Math.round(n) : Math.round(n * 100);
  await db
    .insert(schema.goals)
    .values({ userId: user.id, month, metric, target })
    // Changing the target re-opens the goal so a new, higher target can be won again.
    .onConflictDoUpdate({ target: [schema.goals.userId, schema.goals.month, schema.goals.metric], set: { target, achievedAt: null } });
  revalidatePath("/goals");
}

export async function setGoalsPublic(form: FormData) {
  const user = await requireUser();
  await requirePaidAccess();
  const on = form.get("on") === "true";
  const s = await getSettings(user.id);
  await db
    .insert(schema.notificationSettings)
    .values({ userId: user.id, ...s, goalsPublic: on })
    .onConflictDoUpdate({ target: schema.notificationSettings.userId, set: { goalsPublic: on, updatedAt: new Date() } });
  revalidatePath("/goals");
}
