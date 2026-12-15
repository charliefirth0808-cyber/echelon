import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth/session";
import { userEntitlements } from "@/lib/billing/access";
import { planById, priceIdFor } from "@/lib/billing/plans";
import { canSeeFullSite } from "@/lib/launch";

export const metadata = { title: "Join" };

// Landing spot for the website's Buy buttons: /join?plan=commerce|course|bundle
export default async function JoinPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  if (!(await canSeeFullSite())) redirect("/");
  const { plan: planId } = await searchParams;
  const plan = planById(planId) ?? planById("bundle")!;
  const user = await getCurrentUser();
  if (!user) redirect(`/signup?next=${encodeURIComponent(`/join?plan=${plan.id}`)}`);

  const { ents: current } = await userEntitlements(user);
  const alreadyHas = plan.grants.every((g) => current.has(g));
  const canBuy = Boolean(priceIdFor(plan.id));

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4 py-12">
      <Logo />
      <div className="glass flex w-full max-w-[440px] flex-col gap-5 p-7">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-brand-soft">{plan.name}</span>
          <p className="font-display text-4xl font-semibold">
            {plan.price}
            <span className="text-base font-medium text-muted"> / month</span>
          </p>
          <p className="text-sm text-muted">{plan.blurb}</p>
        </div>
        <ul className="flex flex-col gap-2 text-sm">
          {plan.features.map((f) => (
            <li key={f} className="flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0 text-brand-bright" aria-hidden="true" /> {f}
            </li>
          ))}
        </ul>
        {alreadyHas ? (
          <>
            <p className="rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-brand-soft">You already have this.</p>
            <Link href="/app" className="btn btn-primary">
              Go to Echelon
            </Link>
          </>
        ) : current.size > 0 ? (
          <>
            <p className="text-sm text-muted">You already have a membership. Switch plans from your Subscription page so you&apos;re never billed twice.</p>
            <Link href="/subscription" className="btn btn-primary">
              Go to Subscription
            </Link>
          </>
        ) : canBuy ? (
          <form method="post" action="/api/billing/checkout" className="flex flex-col gap-2">
            <input type="hidden" name="plan" value={plan.id} />
            <button className="btn btn-primary w-full">Continue to secure checkout</button>
            <span className="text-center text-xs text-faint">Billed monthly through Stripe. Cancel anytime.</span>
          </form>
        ) : (
          <p className="text-sm text-warn">This plan isn&apos;t available to buy yet.</p>
        )}
        <p className="text-center text-xs text-faint">Signed in as {user.email}</p>
      </div>
    </main>
  );
}
