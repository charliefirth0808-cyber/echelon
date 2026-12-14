import { CircleDollarSign } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Finances" };

export default function FinancesPage() {
  return (
    <ComingInPhase
      phase={5}
      icon={CircleDollarSign}
      title="Finances"
      body="Gross revenue, fees, refunds, product costs and ad spend, so you see real net profit, with synced and manually entered figures clearly marked."
    />
  );
}
