"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { burnPasswordCheck, hashPassword, verifyPassword } from "@/lib/auth/password";
import { rateLimit, resetRateLimit } from "@/lib/auth/rate-limit";
import { createSession, destroySession, requireUser } from "@/lib/auth/session";
import { fieldErrors, keep, loginSchema, safeNext, signupSchema, type FormState } from "@/lib/auth/validation";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const ip = await clientIp();
  if (!rateLimit(`signup:${ip}`, 10, 60 * 60 * 1000).ok) {
    return { error: "Too many sign-up attempts. Try again in an hour.", values: keep(form, "name", "email") };
  }
  const values = keep(form, "name", "email");
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const { name, email, password, timezone } = parsed.data;

  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (existing) return { fieldErrors: { email: "An account with this email already exists. Log in instead." }, values };

  const [user] = await db
    .insert(schema.users)
    .values({ name, email, timezone, passwordHash: await hashPassword(password) })
    .onConflictDoNothing()
    .returning({ id: schema.users.id });
  if (!user) return { fieldErrors: { email: "An account with this email already exists. Log in instead." }, values };

  await logActivity(user.id, "account.created", "Echelon Commerce account created");
  await createSession(user.id);
  redirect(safeNext(form.get("next")));
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const values = keep(form, "email");
  const parsed = loginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const { email, password } = parsed.data;

  const ip = await clientIp();
  const key = `login:${ip}:${email}`;
  const limit = rateLimit(key, 8, 15 * 60 * 1000);
  if (!limit.ok) {
    const mins = Math.ceil(limit.retryAfterMs / 60000);
    return { error: `Too many attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, values };
  }

  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  const ok = user ? await verifyPassword(user.passwordHash, password) : await burnPasswordCheck(password);
  if (!user || !ok) return { error: "Email or password is incorrect.", values };

  resetRateLimit(key);
  await createSession(user.id);
  redirect(safeNext(form.get("next")));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (form.get("confirm") !== "DELETE") return { error: "Type DELETE to confirm." };
  // Cascades remove sessions, stores (and their encrypted tokens), subscriptions and activity.
  // Phase 6 adds: cancel the Stripe subscription and remove the Discord role first.
  await db.delete(schema.users).where(eq(schema.users.id, user.id));
  await destroySession();
  redirect("/signup?deleted=1");
}
