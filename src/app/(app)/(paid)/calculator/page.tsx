import { PageHeader } from "@/components/page";
import { adProducts } from "@/lib/ads/store";
import { requireUser } from "@/lib/auth/session";
import { Calculator } from "./calculator";

export const metadata = { title: "Profit Calculator" };

const amount = (v: string | undefined) => (v && /^\d{1,7}(\.\d{1,2})?$/.test(v) ? v : undefined);

// ?price= and ?cost= prefill it, so a product idea on the research board can be opened here.
export default async function CalculatorPage({ searchParams }: { searchParams: Promise<{ price?: string; cost?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const products = await adProducts(user.id);
  const price = amount(sp.price);
  const cost = amount(sp.cost);
  return (
    <>
      <PageHeader title="Profit Calculator" subtitle="What one sale really leaves you, the most an ad can cost, and the price that hits your margin. Nothing here is saved." />
      <Calculator products={products.map((p) => ({ id: p.id, title: p.title, priceCents: p.priceCents, costCents: p.costCents }))} start={{ ...(price ? { price } : {}), ...(cost ? { cost } : {}) }} />
    </>
  );
}
