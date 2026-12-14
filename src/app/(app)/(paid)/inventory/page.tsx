import { Boxes } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Inventory" };

export default function InventoryPage() {
  return (
    <ComingInPhase
      phase={4}
      icon={Boxes}
      title="Inventory"
      body="Stock levels across every store, with low-stock and out-of-stock alerts."
    />
  );
}
