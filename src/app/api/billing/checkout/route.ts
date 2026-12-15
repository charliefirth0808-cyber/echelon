import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { statusGrantsAccess } from "@/lib/billing/access";
import { planById, priceIdFor } from "@/lib/billing/plans";
import { stripe } from "@/lib/billing/stripe";
import { billingEnabled, env } from "@/lib/env";
import { isSameOrigin } from "@/lib/same-origin";
import { canSeeFullSite } from "@/lib/launch";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  const base = env().APP_URL;
  if (!user) return NextResponse.redirect(new URL("/login", base), 303);
  if (!(await canSeeFullSite())) return NextResponse.redirect(new URL("/", base), 303);
  if (!billingEnabled()) return NextResponse.redirect(new URL("/subscription?error=not_configured", base), 303);

  const form = await req.formData().catch(() => null);
  const plan = planById(String(form?.get("plan") ?? "commerce"));
  const price = plan ? priceIdFor(plan.id) : undefined;
  if (!plan || !price) return NextResponse.redirect(new URL("/subscription?error=plan", base), 303);

  try {
    const s = stripe();
    let sub = await db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.userId, user.id) });
    if (plan.addon) {
      // Inner Circle stacks on any plan; only block a second Inner Circle subscription.
      const circle = await db.query.circleSubscriptions.findFirst({ where: eq(schema.circleSubscriptions.userId, user.id) });
      if (circle && statusGrantsAccess(circle.status)) return NextResponse.redirect(new URL("/subscription?error=already_circle", base), 303);
    } else if (sub && statusGrantsAccess(sub.status)) {
      // Already paying: plan changes happen in Manage billing, so nobody ends up with two main plans.
      return NextResponse.redirect(new URL("/subscription?error=already", base), 303);
    }

    let customer = sub?.stripeCustomerId;
    if (!customer) {
      const c = await s.customers.create(
        { email: user.email, name: user.name ?? undefined, metadata: { userId: user.id } },
        { idempotencyKey: `customer-${user.id}` },
      );
      customer = c.id;
      await db
        .insert(schema.subscriptions)
        .values({ userId: user.id, stripeCustomerId: customer })
        .onConflictDoUpdate({ target: schema.subscriptions.userId, set: { stripeCustomerId: customer } });
      sub = await db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.userId, user.id) });
    }

    const session = await s.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { userId: user.id, plan: plan.id } },
      allow_promotion_codes: true,
      success_url: `${base}/subscription?checkout=success&plan=${plan.id}`,
      cancel_url: `${base}/subscription?checkout=cancelled`,
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    console.error("[billing] checkout failed", e);
    return NextResponse.redirect(new URL("/subscription?error=checkout", base), 303);
  }
}
