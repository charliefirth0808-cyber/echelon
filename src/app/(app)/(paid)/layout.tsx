import Link from "next/link";
import { requirePaidAccess } from "@/lib/billing/access";

// Pages that need an active Echelon Dashboard or All-Access plan.
export default async function PaidLayout({ children }: { children: React.ReactNode }) {
  const { sub } = await requirePaidAccess();
  return (
    <>
      {sub?.status === "past_due" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          <span className="flex-1">
            <b>Your last payment failed.</b> Stripe will retry your card. Update it to keep access.
          </span>
          <Link href="/subscription" className="btn min-h-[34px] text-[13px]">
            Update payment
          </Link>
        </div>
      )}
      {children}
    </>
  );
}
