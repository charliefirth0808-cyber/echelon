import { BarChart3 } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Analytics" };

export default function AnalyticsPage() {
  return (
    <ComingInPhase
      phase={2}
      icon={BarChart3}
      title="Analytics"
      body="Revenue, order and refund trends, store comparisons and insights built only from your synced data."
    />
  );
}
