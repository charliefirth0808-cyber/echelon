import { Package } from "lucide-react";
import { ComingInPhase } from "@/components/page";

export const metadata = { title: "Products" };

export default function ProductsPage() {
  return (
    <ComingInPhase
      phase={4}
      icon={Package}
      title="Products"
      body="All your listings in one place, searchable and sortable, with edits that sync back to the original store where its API allows."
    />
  );
}
