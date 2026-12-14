import { TrendingUp } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Profit Tracking" };

export default function ProfitPage() {
  return (
    <ComingInPhase
      phase={5}
      icon={TrendingUp}
      title="Profit Tracking"
      body="Enter product costs and expenses and track profit and margin per product, per store and over time."
    />
  );
}
