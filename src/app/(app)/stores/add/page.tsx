import { PageHeader } from "@/components/page";
import { PlatformCatalog } from "@/components/platform-catalog";

export const metadata = { title: "Add Store" };

export default async function AddStorePage({ searchParams }: { searchParams: Promise<{ shopify?: string }> }) {
  const { shopify } = await searchParams;
  return (
    <>
      {shopify === "bad_shop" && (
        <p role="status" className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">
          That doesn&apos;t look like a Shopify store address. It ends in .myshopify.com.
        </p>
      )}
      <PageHeader
        title="Add a store"
        subtitle="Pick a platform. You'll sign in on that platform's own page and approve access, and Echelon stores an encrypted access token."
      />
      <PlatformCatalog />
    </>
  );
}
