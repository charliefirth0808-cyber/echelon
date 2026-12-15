import "server-only";
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { billingEnabled } from "@/lib/env";
import { planById, planForPrice, type Entitlement } from "./plans";

export type SubStatus = (typeof schema.subscriptionStatus.enumValues)[number];
type SubRow = typeof schema.subscriptions.$inferSelect;
export type Grant = typeof schema.accessGrants.$inferSelect;

// Membership rules:
//  - active / trialing: full access to what the plan includes
//  - past_due: access continues while Stripe retries the card (grace period), with a warning banner
//  - anything else: paid pages lock; Settings, Connected Stores, Subscription and Help stay open
//    so members can always disconnect stores or delete their account.
//  - Free access given by an admin (access_grants) adds to whatever the subscription gives.
export function statusGrantsAccess(status: SubStatus | undefined) {
  return status === "active" || status === "trialing" || status === "past_due";
}

export function entitlementsOf(sub: Pick<SubRow, "status" | "priceId"> | undefined | null): Set<Entitlement> {
  if (!sub || !statusGrantsAccess(sub.status)) return new Set();
  // A subscription whose price isn't one of the configured plans (e.g. an old price)
  // keeps dashboard access, the original product.
  const plan = planForPrice(sub.priceId);
  return new Set(plan ? plan.grants : ["commerce"]);
}

export async function getSubscription(userId: string) {
  return db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.userId, userId) });
}

const activeGrantWhere = (email: string, now = new Date()) =>
  and(
    eq(schema.accessGrants.email, email.toLowerCase()),
    isNull(schema.accessGrants.revokedAt),
    lte(schema.accessGrants.startsAt, now),
    or(isNull(schema.accessGrants.endsAt), gt(schema.accessGrants.endsAt, now)),
  );

export async function activeGrants(email: string) {
  return db.select().from(schema.accessGrants).where(activeGrantWhere(email));
}

export function grantEntitlements(grants: Pick<Grant, "plan">[]): Set<Entitlement> {
  return new Set(grants.flatMap((g) => planById(g.plan)?.grants ?? []));
}

export async function getCircleSubscription(userId: string) {
  return db.query.circleSubscriptions.findFirst({ where: eq(schema.circleSubscriptions.userId, userId) });
}

export const circleEntitlements = (c: { status: SubStatus } | undefined | null) =>
  new Set<Entitlement>(c && statusGrantsAccess(c.status) ? ["circle"] : []);

export async function userEntitlements(user: { id: string; email: string }) {
  const [sub, grants, circle] = await Promise.all([getSubscription(user.id), activeGrants(user.email), getCircleSubscription(user.id)]);
  const ents = new Set<Entitlement>([...entitlementsOf(sub), ...grantEntitlements(grants), ...circleEntitlements(circle)]);
  return { ents, sub, grants, circle };
}

export async function requireEntitlement(ent: Entitlement) {
  const user = await requireUser();
  // Without Stripe configured (local development) nothing is locked.
  if (!billingEnabled()) return { user, sub: undefined, grants: [] as Grant[] };
  const { ents, sub, grants } = await userEntitlements(user);
  if (!ents.has(ent)) redirect(`/subscription?locked=${ent}`);
  return { user, sub, grants };
}

export async function hasEntitlement(user: { id: string; email: string }, ent: Entitlement) {
  if (!billingEnabled()) return true;
  return (await userEntitlements(user)).ents.has(ent);
}

export const requirePaidAccess = () => requireEntitlement("commerce");
