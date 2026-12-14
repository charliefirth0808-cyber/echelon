import { FileText } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <ComingInPhase
      phase={5}
      icon={FileText}
      title="Reports"
      body="CSV and Excel exports for orders, products, customers, revenue, expenses, profit and store performance, for any date range."
    />
  );
}
