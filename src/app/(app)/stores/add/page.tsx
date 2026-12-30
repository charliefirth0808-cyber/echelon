import { redirect } from "next/navigation";

// "Add a store" now lives on the Stores page. Old links, and Shopify's "bad address" bounce, land there.
export default async function AddStorePage({ searchParams }: { searchParams: Promise<{ shopify?: string }> }) {
  const { shopify } = await searchParams;
  redirect(`/stores${shopify === "bad_shop" ? "?shopify=bad_shop" : ""}#platforms`);
}
