import { Users } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Customers" };

export default function CustomersPage() {
  return (
    <ComingInPhase
      phase={4}
      icon={Users}
      title="Customers"
      body="Buyers from all your stores with lifetime spend and order history. Matches across platforms use real identifiers like email, never names alone."
    />
  );
}
