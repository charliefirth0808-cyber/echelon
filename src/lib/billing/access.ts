import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { billingEnabled } from "@/lib/env";
import { planForPrice, type Entitlement } from "./plans";

export type SubStatus = (typeof schema.subscriptionStatus.enumValues)[number];
type SubRow = typeof schema.subscriptions.$inferSelect;

// Membership rules:
//  - active / trialing: full access to what the plan includes
//  - past_due: access continues while Stripe retries the card (grace period), with a warning banner
//  - anything else: paid pages lock; Settings, Connected Stores, Subscription and Help stay open
//    so members can always disconnect stores or delete their account.
export function statusGrantsAccess(status: SubStatus | undefined) {
  return status === "active" || status === "trialing" || status === "past_due";
}

export function entitlementsOf(sub: Pick<SubRow, "status" | "priceId"> | undefined | null): Set<Entitlement> {
  if (!sub || !statusGrantsAccess(sub.status)) return new Set();
  // A subscription whose price isn't one of the configured plans (e.g. an old price)
  // keeps Echelon Commerce access, the original product.
  const plan = planForPrice(sub.priceId);
  return new Set(plan ? plan.grants : ["commerce"]);
}

export async function getSubscription(userId: string) {
  return db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.userId, userId) });
}

export async function requireEntitlement(ent: Entitlement) {
  const user = await requireUser();
  // Without Stripe configured (local development) nothing is locked.
  if (!billingEnabled()) return { user, sub: undefined, unlocked: true };
  const sub = await getSubscription(user.id);
  if (!entitlementsOf(sub).has(ent)) redirect(`/subscription?locked=${ent}`);
  return { user, sub, unlocked: true };
}

export async function hasEntitlement(userId: string, ent: Entitlement) {
  if (!billingEnabled()) return true;
  return entitlementsOf(await getSubscription(userId)).has(ent);
}

// Back-compat name used by the paid pages.
export const requirePaidAccess = () => requireEntitlement("commerce");
