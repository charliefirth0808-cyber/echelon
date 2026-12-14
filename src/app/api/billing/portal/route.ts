import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getSubscription } from "@/lib/billing/access";
import { stripe } from "@/lib/billing/stripe";
import { billingEnabled, env } from "@/lib/env";
import { isSameOrigin } from "@/lib/same-origin";

// Stripe's hosted page for cancelling, changing card and downloading invoices.
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const base = env().APP_URL;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", base), 303);
  if (!billingEnabled()) return NextResponse.redirect(new URL("/subscription?error=not_configured", base), 303);
  const sub = await getSubscription(user.id);
  if (!sub?.stripeCustomerId) return NextResponse.redirect(new URL("/subscription", base), 303);
  try {
    const portal = await stripe().billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${base}/subscription`,
    });
    return NextResponse.redirect(portal.url, 303);
  } catch (e) {
    console.error("[billing] portal failed", e);
    return NextResponse.redirect(new URL("/subscription?error=portal", base), 303);
  }
}
