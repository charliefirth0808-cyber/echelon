import "server-only";
import { eq, or } from "drizzle-orm";
import type Stripe from "stripe";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { setDiscordRole } from "@/lib/discord-role";
import { entitlementsOf, statusGrantsAccess, type SubStatus } from "./access";
import { discordRoleFor, planForPrice } from "./plans";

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

  const before = entitlementsOf(existing);
  const after = entitlementsOf({ status, priceId });
  if (existing?.status !== status) {
    await logActivity(userId, `billing.${status}`, STATUS_TEXT[status], { level: status === "past_due" || status === "unpaid" ? "warn" : "info" });
  } else if (existing?.priceId && existing.priceId !== priceId) {
    await logActivity(userId, "billing.plan_changed", `Plan changed to ${planForPrice(priceId)?.name ?? "a new plan"}`);
  }
  const changed = (["commerce", "course"] as const).filter((e) => before.has(e) !== after.has(e));
  if (changed.length) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { discordId: true } });
    for (const ent of changed) {
      const result = await setDiscordRole(user?.discordId, discordRoleFor(ent), after.has(ent));
      if (!result.startsWith("skipped")) {
        await logActivity(userId, "discord.role", `Discord ${ent === "course" ? "course" : "Echelon Commerce"} role: ${result}`, { level: result.startsWith("failed") ? "error" : "info" });
      }
    }
  }
  return { applied: true, status };
}
