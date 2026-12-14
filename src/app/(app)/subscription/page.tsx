import { CheckCircle2, CreditCard } from "lucide-react";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { getSubscription, statusGrantsAccess } from "@/lib/billing/access";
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
  "locked=1": "That page needs an active Echelon Commerce membership.",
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
  const s = STATUS[status];
  const history = enabled ? await invoices(sub?.stripeCustomerId) : { items: [], error: false };

  return (
    <>
      <PageHeader title="Subscription" subtitle="Your Echelon Commerce membership and billing." />
      {noticeKey && (
        <p role="status" className={`rounded-xl border px-4 py-3 text-sm ${noticeKey.startsWith("checkout=success") ? "border-brand/30 bg-brand/10 text-brand-soft" : "border-warn/30 bg-warn/10 text-warn"}`}>
          {NOTICE[noticeKey]}
        </p>
      )}

      <section className="glass flex flex-wrap gap-6 p-6">
        <div className="flex min-w-[260px] flex-1 flex-col gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl font-semibold">Echelon Commerce</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
          </div>
          <p className="font-display text-4xl font-semibold">
            $10<span className="text-base font-medium text-muted"> / month</span>
          </p>
          {sub?.currentPeriodEnd && has && (
            <p className="text-sm text-muted">
              {sub.cancelAtPeriodEnd ? "Access ends" : "Renews"} on <b className="text-fg">{date(sub.currentPeriodEnd)}</b>
              {sub.cancelAtPeriodEnd && ". You won't be charged again."}
            </p>
          )}
          {status === "past_due" && <p className="text-sm text-danger">Your last payment failed. Update your card in Manage billing to keep access.</p>}
          <ul className="flex flex-col gap-1.5 text-sm text-muted">
            {["Connect multiple Shopify stores and eBay accounts", "Combined dashboard, charts and store comparison", "Profit tracking and exports", "Echelon Commerce role in the Discord"].map((f) => (
              <li key={f} className="flex items-center gap-2">
                <CheckCircle2 size={15} className="text-brand-bright" aria-hidden="true" /> {f}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col justify-end gap-2">
          {!enabled ? (
            <>
              <button className="btn" disabled>
                Subscribe
              </button>
              <span className="text-xs text-faint">Billing turns on once Stripe keys are added to the server.</span>
            </>
          ) : has ? (
            <form method="post" action="/api/billing/portal">
              <button className="btn">
                <CreditCard size={16} aria-hidden="true" /> Manage billing
              </button>
            </form>
          ) : (
            <>
              <form method="post" action="/api/billing/checkout">
                <button className="btn btn-primary">Subscribe for $10/month</button>
              </form>
              {sub?.stripeCustomerId && (
                <form method="post" action="/api/billing/portal">
                  <button className="btn w-full">Billing history & cards</button>
                </form>
              )}
            </>
          )}
          <span className="text-xs text-faint">Secure checkout by Stripe. Cancel anytime.</span>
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
