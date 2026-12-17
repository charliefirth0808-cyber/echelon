"use server";

import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { getSettings } from "@/lib/notify";

export async function setDailyBrief(form: FormData) {
  const user = await requireUser();
  await requirePaidAccess();
  const on = form.get("on") === "true";
  const s = await getSettings(user.id);
  await db
    .insert(schema.notificationSettings)
    .values({ userId: user.id, ...s, dailyBrief: on })
    .onConflictDoUpdate({ target: schema.notificationSettings.userId, set: { dailyBrief: on, updatedAt: new Date() } });
  revalidatePath("/brief");
  revalidatePath("/settings");
}
