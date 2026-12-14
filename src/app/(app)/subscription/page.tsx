import { CreditCard } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Subscription" };

export default function SubscriptionPage() {
  return (
    <ComingInPhase
      phase={6}
      icon={CreditCard}
      title="Subscription"
      body="The $10/month Echelon Commerce plan through Stripe: checkout, billing history, cancellation and automatic Discord role sync."
    />
  );
}
