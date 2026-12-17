"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";

const int = (v: FormDataEntryValue | null, min: number, max: number, fallback: number) => {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

export async function saveCash(form: FormData) {
  const user = await requireUser();
  await requirePaidAccess();
  const raw = String(form.get("cash") ?? "").replace(/[$,\s]/g, "");
  const dollars = Number(raw);
  const cents = Number.isFinite(dollars) ? Math.max(-10_000_000, Math.min(100_000_000, Math.round(dollars * 100))) : 0;
  await db
    .insert(schema.plannerSettings)
    .values({ userId: user.id, cashOnHandCents: cents })
    .onConflictDoUpdate({ target: schema.plannerSettings.userId, set: { cashOnHandCents: cents, updatedAt: new Date() } });
  revalidatePath("/restock");
}

export async function savePlan(form: FormData) {
  const user = await requireUser();
  await requirePaidAccess();
  const productId = String(form.get("productId") ?? "");
  const [p] = await db
    .select({ id: schema.products.id })
    .from(schema.products)
    .where(and(eq(schema.products.id, productId), eq(schema.products.userId, user.id)));
  if (!p) return;
  const leadTimeDays = int(form.get("lead"), 1, 120, 12);
  const coverDays = int(form.get("cover"), 7, 180, 30);
  await db
    .insert(schema.productPlans)
    .values({ productId: p.id, userId: user.id, leadTimeDays, coverDays })
    .onConflictDoUpdate({ target: schema.productPlans.productId, set: { leadTimeDays, coverDays, updatedAt: new Date() } });
  revalidatePath("/restock");
}
