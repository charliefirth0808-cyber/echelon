import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { billingEnabled } from "@/lib/env";

export type SubStatus = (typeof schema.subscriptionStatus.enumValues)[number];

// Membership rules:
//  - active / trialing: full access
//  - past_due: full access while Stripe retries the card (grace period), with a warning banner
//  - anything else: paid pages are locked; Settings, Connected Stores, Subscription and Help stay
//    open so members can always disconnect stores or delete their account.
export function statusGrantsAccess(status: SubStatus | undefined) {
  return status === "active" || status === "trialing" || status === "past_due";
}

export async function getSubscription(userId: string) {
  return db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.userId, userId) });
}

export async function requirePaidAccess() {
  const user = await requireUser();
  // Without Stripe configured (local development) nothing is locked.
  if (!billingEnabled()) return { user, sub: undefined };
  const sub = await getSubscription(user.id);
  if (!statusGrantsAccess(sub?.status)) redirect("/subscription?locked=1");
  return { user, sub };
}
