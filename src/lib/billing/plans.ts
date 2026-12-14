import { env } from "@/lib/env";

export type Entitlement = "commerce" | "course";
export type PlanId = "commerce" | "course" | "bundle";

export interface Plan {
  id: PlanId;
  name: string;
  price: string; // display only; Stripe holds the real amount
  blurb: string;
  grants: Entitlement[];
  features: string[];
}

export const PLANS: Plan[] = [
  {
    id: "commerce",
    name: "Echelon Dashboard",
    price: "$10",
    blurb: "Every store in one dashboard.",
    grants: ["commerce"],
    features: ["Connect Shopify stores and eBay accounts", "Revenue, orders and profit in one view", "Store comparison and insights", "ECHELON DASHBOARD role in Discord"],
  },
  {
    id: "course",
    name: "Echelon Course",
    price: "$20",
    blurb: "The full dropshipping course.",
    grants: ["course"],
    features: ["Every lesson, step by step", "New lessons as they're released", "COURSE MEMBER role in Discord"],
  },
  {
    id: "bundle",
    name: "Echelon All-Access",
    price: "$25",
    blurb: "Course and dashboard together.",
    grants: ["commerce", "course"],
    features: ["Everything in Echelon Course", "Everything in Echelon Dashboard", "Both Discord roles", "Save $5 every month"],
  },
];

export const planById = (id: string | null | undefined) => PLANS.find((p) => p.id === id);

export function priceIdFor(plan: PlanId): string | undefined {
  const e = env();
  return { commerce: e.STRIPE_PRICE_ID, course: e.STRIPE_PRICE_COURSE, bundle: e.STRIPE_PRICE_BUNDLE }[plan] || undefined;
}

export function planForPrice(priceId: string | null | undefined): Plan | undefined {
  if (!priceId) return undefined;
  return PLANS.find((p) => priceIdFor(p.id) === priceId);
}

export const availablePlans = () => PLANS.filter((p) => priceIdFor(p.id));

export function discordRoleFor(ent: Entitlement): string | undefined {
  return ent === "commerce" ? env().DISCORD_ROLE_ID : env().DISCORD_COURSE_ROLE_ID;
}
