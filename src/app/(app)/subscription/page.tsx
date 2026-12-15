import { CheckCircle2, CreditCard } from "lucide-react";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { activeGrants, getCircleSubscription, entitlementsOf, getSubscription, statusGrantsAccess } from "@/lib/billing/access";
import { availablePlans, MAIN_PLANS, planById, planForPrice, priceIdFor } from "@/lib/billing/plans";
import { Gift } from "lucide-react";
import { stripe } from "@/lib/billing/stripe";
import { billingEnabled } from "@/lib/env";

export const metadata = { title: "Subscription" };

const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: "Active", cls: "text-brand-soft bg-brand/14" },
  trialing: { label: "Trial", cls: "text-brand-soft bg-brand/14" },
  past_due: { label: "Payment failed", cls: "text-danger bg-danger/12" },
  unpaid: { label: "Unpaid", cls: "text-danger bg-danger/12" },
  canceled: { label: "Ended", cls: "text-muted bg-white/6" },
  incomplete: { label: "Checkout not finished", cls: "text-warn bg-warn/10" },
  inactive: { label: "Not subscribed", cls: "text-muted bg-white/6" },
};

const NOTICE: Record<string, string> = {
  "checkout=success": "Thanks for subscribing! Your access turns on as soon as Stripe confirms the payment (usually a few seconds). Refresh if it hasn't yet.",
  "checkout=cancelled": "Checkout was cancelled. You haven't been charged.",
  "locked=1": "That page needs an active Echelon membership.",
  "locked=commerce": "The dashboard is part of Echelon Dashboard and All-Access.",
  "locked=course": "The course is part of Echelon Course and All-Access.",
  "error=already": "You already have a membership. Use Manage billing to switch plans.",
  "error=already_circle": "You're already in the Inner Circle.",
  "locked=circle": "That's part of the Echelon Inner Circle.",
  "error=plan": "That plan isn't available yet.",
  "error=checkout": "We couldn't start checkout. Try again in a moment.",
  "error=portal": "We couldn't open billing. Try again in a moment.",
  "error=not_configured": "Billing isn't set up on this server yet.",
};

const date = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

async function invoices(customer: string | null | undefined) {
  if (!customer) return { items: [], error: false };
  try {
    const list = await stripe().invoices.list({ customer, limit: 12 });
    return {
      items: list.data.map((i) => ({ id: i.id, created: new Date(i.created * 1000), amount: i.amount_paid || i.amount_due, status: i.status ?? "draft", url: i.hosted_invoice_url })),
      error: false,
    };
  } catch {
    return { items: [], error: true };
  }
}

export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const noticeKey = Object.keys(NOTICE).find((k) => {
    const [key, val] = k.split("=");
    return sp[key] === val;
  });
  const enabled = billingEnabled();
  const sub = await getSubscription(user.id);
  const status = sub?.status ?? "inactive";
  const has = statusGrantsAccess(status);
  const ents = entitlementsOf(sub);
  const plan = planForPrice(sub?.priceId);
  const gifts = await activeGrants(user.email);
  const purchasable = availablePlans().filter((p) => !p.addon);
  const circle = await getCircleSubscription(user.id);
  const inCircle = statusGrantsAccess(circle?.status ?? "inactive") || gifts.some((g) => g.plan === "circle");
  const circlePlan = planById("circle")!;
  const circleBuyable = enabled && Boolean(priceIdFor("circle"));
  const s = STATUS[status];
  const history = enabled ? await invoices(sub?.stripeCustomerId) : { items: [], error: false };

  return (
    <>
      <PageHeader title="Membership" subtitle="Your Echelon plan and billing." />
      {noticeKey && (
        <p role="status" className={`rounded-xl border px-4 py-3 text-sm ${noticeKey.startsWith("checkout=success") ? "border-brand/30 bg-brand/10 text-brand-soft" : "border-warn/30 bg-warn/10 text-warn"}`}>
          {NOTICE[noticeKey]}
        </p>
      )}

      {gifts.length > 0 && (
        <section className="glass flex flex-col gap-2 border-brand/30 p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Gift size={17} className="text-brand-bright" aria-hidden="true" /> Free access from Echelon
          </h2>
          <ul className="flex flex-col gap-1 text-sm text-muted">
            {gifts.map((g) => (
              <li key={g.id}>
                <b className="text-fg">{planById(g.plan)?.name ?? g.plan}</b> {g.endsAt ? `until ${date(g.endsAt)}` : "with no end date"}. No payment needed.
              </li>
            ))}
          </ul>
        </section>
      )}

      {has ? (
        <section className="glass flex flex-wrap gap-6 p-6">
          <div className="flex min-w-[260px] flex-1 flex-col gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-xl font-semibold">{plan?.name ?? "Echelon membership"}</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
            </div>
            {plan && (
              <p className="font-display text-4xl font-semibold">
                {plan.price}
                <span className="text-base font-medium text-muted"> / month</span>
              </p>
            )}
            {sub?.currentPeriodEnd && (
              <p className="text-sm text-muted">
                {sub.cancelAtPeriodEnd ? "Access ends" : "Renews"} on <b className="text-fg">{date(sub.currentPeriodEnd)}</b>
                {sub.cancelAtPeriodEnd && ". You won't be charged again."}
              </p>
            )}
            {status === "past_due" && <p className="text-sm text-danger">Your last payment failed. Update your card in Manage billing to keep access.</p>}
            <p className="text-sm text-muted">
              Includes: {[ents.has("commerce") && "Echelon Dashboard", ents.has("course") && "Echelon Course"].filter(Boolean).join(" + ")}
            </p>
          </div>
          <div className="flex flex-col justify-end gap-2">
            <form method="post" action="/api/billing/portal">
              <button className="btn">
                <CreditCard size={16} aria-hidden="true" /> Manage billing
              </button>
            </form>
            <span className="text-xs text-faint">Switch plans, change card or cancel.</span>
          </div>
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          {status !== "inactive" && (
            <p className="text-sm text-muted">
              Membership status: <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
            </p>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-3.5">
            {(enabled ? purchasable : MAIN_PLANS).map((p) => (
              <div key={p.id} className={`glass flex flex-col gap-3 p-5 ${p.id === "bundle" ? "border-brand/35" : ""}`}>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold">{p.name}</h2>
                  {p.id === "bundle" && <span className="rounded-full bg-brand/14 px-2 py-0.5 text-[11px] font-semibold text-brand-soft">Best value</span>}
                </div>
                <p className="font-display text-3xl font-semibold">
                  {p.price}
                  <span className="text-sm font-medium text-muted"> / month</span>
                </p>
                <ul className="flex flex-1 flex-col gap-1.5 text-sm text-muted">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0 text-brand-bright" aria-hidden="true" /> {f}
                    </li>
                  ))}
                </ul>
                {enabled ? (
                  <form method="post" action="/api/billing/checkout">
                    <input type="hidden" name="plan" value={p.id} />
                    <button className={`btn w-full ${p.id === "bundle" ? "btn-primary" : ""}`}>Subscribe</button>
                  </form>
                ) : (
                  <button className="btn w-full" disabled>
                    Subscribe
                  </button>
                )}
              </div>
            ))}
          </div>
          {!enabled && <span className="text-xs text-faint">Billing turns on once Stripe keys are added to the server.</span>}
          {enabled && sub?.stripeCustomerId && (
            <form method="post" action="/api/billing/portal">
              <button className="btn">Billing history & cards</button>
            </form>
          )}
          <span className="text-xs text-faint">Secure checkout by Stripe. Cancel anytime.</span>
        </section>
      )}

      <section id="circle" className="glass flex flex-wrap gap-6 border-[#c9a227]/30 p-6">
        <div className="flex min-w-[260px] flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-xl font-semibold">{circlePlan.name}</h2>
            {inCircle ? (
              <span className="rounded-full bg-[#c9a227]/15 px-2.5 py-0.5 text-xs font-semibold text-[#e6c766]">Member</span>
            ) : (
              <span className="rounded-full bg-[#c9a227]/15 px-2.5 py-0.5 text-xs font-semibold text-[#e6c766]">Add-on · works with any plan</span>
            )}
          </div>
          <p className="font-display text-4xl font-semibold">
            {circlePlan.price}
            <span className="text-base font-medium text-muted"> / month</span>
          </p>
          {!inCircle && <p className="text-sm text-[#e6c766]">Founding price for the first 50 members, then $25/month. Founding members keep $15.</p>}
          {circle?.currentPeriodEnd && statusGrantsAccess(circle.status) && (
            <p className="text-sm text-muted">
              {circle.cancelAtPeriodEnd ? "Access ends" : "Renews"} on <b className="text-fg">{date(circle.currentPeriodEnd)}</b>
            </p>
          )}
          <ul className="grid gap-1.5 text-sm text-muted sm:grid-cols-2">
            {circlePlan.features.map((f) => (
              <li key={f} className="flex items-center gap-2">
                <CheckCircle2 size={14} className="shrink-0 text-[#e6c766]" aria-hidden="true" /> {f}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col justify-end gap-2">
          {inCircle ? (
            <>
              <a href="/circle" className="btn btn-primary">Open Inner Circle</a>
              {circle?.stripeCustomerId && (
                <form method="post" action="/api/billing/portal">
                  <button className="btn w-full">Manage billing</button>
                </form>
              )}
            </>
          ) : circleBuyable ? (
            <form method="post" action="/api/billing/checkout">
              <input type="hidden" name="plan" value="circle" />
              <button className="btn btn-primary">Join the Inner Circle</button>
            </form>
          ) : (
            <button className="btn" disabled>
              Opening soon
            </button>
          )}
        </div>
      </section>

      <section className="glass flex flex-col gap-3 p-6">
        <h2 className="text-[15px] font-semibold">Billing history</h2>
        {history.error ? (
          <p className="text-sm text-warn">Couldn&apos;t load invoices from Stripe right now.</p>
        ) : history.items.length === 0 ? (
          <p className="text-sm text-faint">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-faint">
                  <th scope="col" className="py-2 font-medium">Date</th>
                  <th scope="col" className="py-2 font-medium">Amount</th>
                  <th scope="col" className="py-2 font-medium">Status</th>
                  <th scope="col" className="py-2 font-medium">Invoice</th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((i) => (
                  <tr key={i.id} className="border-t border-line">
                    <td className="py-2.5">{date(i.created)}</td>
                    <td className="py-2.5">{usd(i.amount)}</td>
                    <td className="py-2.5 capitalize">{i.status}</td>
                    <td className="py-2.5">
                      {i.url ? (
                        <a href={i.url} target="_blank" rel="noreferrer" className="text-brand-bright hover:text-brand-soft">
                          View
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
