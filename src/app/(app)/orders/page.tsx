import { ShoppingBag } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <ComingInPhase
      phase={4}
      icon={ShoppingBag}
      title="Orders"
      body="Every order from every connected store in one list, with filters for unfulfilled, fulfilled, pending, cancelled and refunded, plus tracking and refunds where the platform allows them."
    />
  );
}
