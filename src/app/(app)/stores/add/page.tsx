import { PageHeader } from "@/components/page";
import { PlatformCatalog } from "@/components/platform-catalog";

export const metadata = { title: "Add Store" };

export default function AddStorePage() {
  return (
    <>
      <PageHeader
        title="Add a store"
        subtitle="Pick a platform. You'll sign in on that platform's own page and approve access, and Echelon stores an encrypted access token."
      />
      <PlatformCatalog />
    </>
  );
}
