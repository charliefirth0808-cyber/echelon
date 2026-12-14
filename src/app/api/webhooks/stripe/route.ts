import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { applySubscription } from "@/lib/billing/sync";
import { env } from "@/lib/env";

// Stripe → Echelon. Every request is signature-checked; each event id is applied once.
// Events to enable in Stripe: customer.subscription.created, .updated, .deleted,
// invoice.payment_failed, invoice.paid.
export async function POST(req: Request) {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret) return new NextResponse("Webhook not configured", { status: 503 });

  const raw = await req.text();
  const sig = req.headers.get("stripe-signature");
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(raw, sig ?? "", secret);
  } catch {
    return new NextResponse("Invalid signature", { status: 400 });
  }

  const [fresh] = await db
    .insert(schema.stripeEvents)
    .values({ id: event.id, type: event.type })
    .onConflictDoNothing()
    .returning({ id: schema.stripeEvents.id });
  if (!fresh) return NextResponse.json({ received: true, duplicate: true });

  try {
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed": {
        const result = await applySubscription(event.data.object, event.created);
        return NextResponse.json({ received: true, ...result });
      }
      case "invoice.payment_failed": {
        // Status itself changes through customer.subscription.updated; this only records the attempt.
        const inv = event.data.object;
        const userId = inv.parent?.subscription_details?.metadata?.userId;
        if (userId) await logActivity(userId, "billing.payment_failed", "A payment for your Echelon membership failed", { level: "warn" });
        break;
      }
    }
    return NextResponse.json({ received: true });
  } catch (e) {
    // Let Stripe retry: forget the event id so the retry is processed.
    await db.delete(schema.stripeEvents).where(eq(schema.stripeEvents.id, event.id));
    console.error("[stripe webhook] failed", event.type, e);
    return new NextResponse("Processing failed", { status: 500 });
  }
}
