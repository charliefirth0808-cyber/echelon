"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { requireAdmin } from "@/lib/admin";
import type { FormState } from "@/lib/auth/validation";
import { emailSchema } from "@/lib/auth/validation";
import { userEntitlements } from "@/lib/billing/access";
import { planById } from "@/lib/billing/plans";
import { applyRoleChanges } from "@/lib/billing/roles";

const grantSchema = z.object({
  email: emailSchema,
  plan: z.enum(["commerce", "course", "bundle", "circle"]),
  duration: z.string(),
  customMonths: z.string().optional(),
  note: z.string().trim().max(200).optional(),
});

function addMonths(d: Date, n: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
}

async function findUser(email: string) {
  return db.query.users.findFirst({ where: eq(schema.users.email, email), columns: { id: true, email: true } });
}

export async function grantAccess(_: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = grantSchema.safeParse(Object.fromEntries(form));
  const values = { email: String(form.get("email") ?? ""), note: String(form.get("note") ?? "") };
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { fieldErrors: fe, values };
  }
  const { email, plan, duration, customMonths, note } = parsed.data;
  let months: number | null;
  if (duration === "forever") months = null;
  else if (duration === "custom") {
    const n = Number(customMonths);
    if (!Number.isInteger(n) || n < 1 || n > 120) return { fieldErrors: { customMonths: "Enter 1 to 120 months." }, values };
    months = n;
  } else months = Number(duration);
  if (months !== null && (!Number.isInteger(months) || months < 1)) return { fieldErrors: { duration: "Pick a length." }, values };

  const now = new Date();
  const user = await findUser(email);
  const before = user ? (await userEntitlements(user)).ents : new Set<never>();
  await db.insert(schema.accessGrants).values({
    email,
    plan,
    startsAt: now,
    endsAt: months === null ? null : addMonths(now, months),
    note: note || null,
    createdBy: admin.email,
  });
  if (user) {
    const after = (await userEntitlements(user)).ents;
    const p = planById(plan)!;
    await logActivity(user.id, "grant.added", `Free ${p.name} access added${months === null ? "" : ` for ${months} month${months === 1 ? "" : "s"}`}`);
    await applyRoleChanges(user.id, before, after);
  }
  revalidatePath("/admin/members");
  redirect(`/admin/members?granted=${encodeURIComponent(email)}`);
}

export async function revokeGrant(form: FormData) {
  await requireAdmin();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const grant = await db.query.accessGrants.findFirst({ where: eq(schema.accessGrants.id, id.data) });
  if (!grant || grant.revokedAt) return;
  const user = await findUser(grant.email);
  const before = user ? (await userEntitlements(user)).ents : new Set<never>();
  await db.update(schema.accessGrants).set({ revokedAt: new Date() }).where(eq(schema.accessGrants.id, grant.id));
  if (user) {
    const after = (await userEntitlements(user)).ents;
    await logActivity(user.id, "grant.revoked", `Free ${planById(grant.plan)?.name ?? ""} access ended`);
    await applyRoleChanges(user.id, before, after);
  }
  revalidatePath("/admin/members");
}
