import "server-only";
import { eq, or } from "drizzle-orm";
import type Stripe from "stripe";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { circleEntitlements, entitlementsOf, statusGrantsAccess, type SubStatus } from "./access";
import { isCirclePrice, planForPrice } from "./plans";
import { applyRoleChanges, grantEntsForUser } from "./roles";

const KNOWN: SubStatus[] = ["trialing", "active", "past_due", "canceled", "unpaid", "incomplete"];

export function mapStatus(s: Stripe.Subscription.Status): SubStatus {
  if (s === "incomplete_expired") return "canceled";
  if (s === "paused") return "inactive";
  return (KNOWN as string[]).includes(s) ? (s as SubStatus) : "inactive";
}

export function periodEnd(sub: Stripe.Subscription): Date | null {
  // Newer API versions put the period on each item.
  const ends = sub.items?.data?.map((i) => i.current_period_end).filter(Boolean) ?? [];
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const t = ends.length ? Math.min(...ends) : legacy;
  return t ? new Date(t * 1000) : null;
}

const customerId = (c: string | Stripe.Customer | Stripe.DeletedCustomer) => (typeof c === "string" ? c : c.id);

const STATUS_TEXT: Record<SubStatus, string> = {
  active: "Subscription active",
  trialing: "Free trial started",
  past_due: "Payment failed. Stripe will retry your card; update it in Billing to keep access",
  canceled: "Subscription ended",
  unpaid: "Subscription unpaid. Access is paused",
  incomplete: "Checkout not finished",
  inactive: "Subscription inactive",
};

// Applies a subscription snapshot from a Stripe event. Events can arrive out of
// order, so a snapshot older than the last one applied is ignored.
export async function applySubscription(sub: Stripe.Subscription, eventCreated: number) {
  const firstPrice = sub.items?.data?.[0]?.price?.id;
  if (isCirclePrice(firstPrice) || sub.metadata?.plan === "circle") return applyCircleSubscription(sub, eventCreated);
  const cust = customerId(sub.customer);
  const metaUser = sub.metadata?.userId;
  const existing = await db.query.subscriptions.findFirst({
    where: or(
      eq(schema.subscriptions.stripeCustomerId, cust),
      ...(metaUser ? [eq(schema.subscriptions.userId, metaUser)] : []),
    ),
  });
  const userId = existing?.userId ?? metaUser;
  if (!userId) return { applied: false, reason: "no matching user" };

  const eventAt = new Date(eventCreated * 1000);
  if (existing?.lastEventAt && existing.lastEventAt > eventAt) return { applied: false, reason: "stale event" };
  // A customer can hold an old canceled subscription and a new one; never let the old one win.
  if (existing?.stripeSubscriptionId && existing.stripeSubscriptionId !== sub.id && statusGrantsAccess(existing.status) && !statusGrantsAccess(mapStatus(sub.status))) {
    return { applied: false, reason: "older subscription" };
  }

  const status = mapStatus(sub.status);
  const priceId = sub.items?.data?.[0]?.price?.id ?? existing?.priceId ?? null;
  const values = {
    userId,
    stripeCustomerId: cust,
    stripeSubscriptionId: sub.id,
    priceId,
    status,
    currentPeriodEnd: periodEnd(sub),
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end || sub.cancel_at),
    lastEventAt: eventAt,
    updatedAt: new Date(),
  };
  await db.insert(schema.subscriptions).values(values).onConflictDoUpdate({ target: schema.subscriptions.userId, set: values });

  // Free access from an admin counts too, so a role isn't removed while a giveaway is still running.
  const free = await grantEntsForUser(userId);
  const before = new Set([...entitlementsOf(existing), ...free]);
  const after = new Set([...entitlementsOf({ status, priceId }), ...free]);
  if (existing?.status !== status) {
    await logActivity(userId, `billing.${status}`, STATUS_TEXT[status], { level: status === "past_due" || status === "unpaid" ? "warn" : "info" });
  } else if (existing?.priceId && existing.priceId !== priceId) {
    await logActivity(userId, "billing.plan_changed", `Plan changed to ${planForPrice(priceId)?.name ?? "a new plan"}`);
  }
  await applyRoleChanges(userId, before, after);
  return { applied: true, status };
}

// Inner Circle add-on: same rules, its own row, so it never replaces the member's main plan.
async function applyCircleSubscription(sub: Stripe.Subscription, eventCreated: number) {
  const cust = customerId(sub.customer);
  const metaUser = sub.metadata?.userId;
  const existing = await db.query.circleSubscriptions.findFirst({
    where: or(eq(schema.circleSubscriptions.stripeSubscriptionId, sub.id), ...(metaUser ? [eq(schema.circleSubscriptions.userId, metaUser)] : [])),
  });
  let userId: string | undefined = existing?.userId ?? metaUser;
  if (!userId) {
    const main = await db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.stripeCustomerId, cust) });
    userId = main?.userId;
  }
  if (!userId) return { applied: false, reason: "no matching user" };
  const uid: string = userId;
  const eventAt = new Date(eventCreated * 1000);
  if (existing?.lastEventAt && existing.lastEventAt > eventAt) return { applied: false, reason: "stale event" };
  if (existing?.stripeSubscriptionId && existing.stripeSubscriptionId !== sub.id && statusGrantsAccess(existing.status) && !statusGrantsAccess(mapStatus(sub.status))) {
    return { applied: false, reason: "older subscription" };
  }
  const status = mapStatus(sub.status);
  const values = {
    userId: uid,
    stripeCustomerId: cust,
    stripeSubscriptionId: sub.id,
    priceId: sub.items?.data?.[0]?.price?.id ?? existing?.priceId ?? null,
    status,
    currentPeriodEnd: periodEnd(sub),
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end || sub.cancel_at),
    lastEventAt: eventAt,
    updatedAt: new Date(),
  };
  await db.insert(schema.circleSubscriptions).values(values).onConflictDoUpdate({ target: schema.circleSubscriptions.userId, set: values });
  const free = await grantEntsForUser(uid);
  const before = new Set([...circleEntitlements(existing), ...free]);
  const after = new Set([...circleEntitlements({ status }), ...free]);
  if (existing?.status !== status) {
    await logActivity(uid, `billing.circle_${status}`, `Inner Circle: ${STATUS_TEXT[status].toLowerCase()}`, { level: status === "past_due" || status === "unpaid" ? "warn" : "info" });
  }
  await applyRoleChanges(uid, before, after);
  return { applied: true, status };
}
