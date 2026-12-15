import { env } from "@/lib/env";

export type Entitlement = "commerce" | "course" | "circle";
export type PlanId = "commerce" | "course" | "bundle" | "circle";

export interface Plan {
  id: PlanId;
  name: string;
  price: string; // display only; Stripe holds the real amount
  blurb: string;
  grants: Entitlement[];
  features: string[];
  // Add-ons stack on top of a main plan with their own subscription.
  addon?: boolean;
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
  {
    id: "circle",
    name: "Echelon Inner Circle",
    price: "$15",
    blurb: "Get ahead, get help, save money.",
    grants: ["circle"],
    addon: true,
    features: [
      "Weekly product picks and winning ads breakdowns",
      "Monthly live call with store hot seats",
      "Priority answers and accountability pods",
      "25% off themes, audits and ad packs",
      "Templates, giveaways and early access",
      "INNER CIRCLE role and private channels",
    ],
  },
];

export const MAIN_PLANS = PLANS.filter((p) => !p.addon);

export const planById = (id: string | null | undefined) => PLANS.find((p) => p.id === id);

export function priceIdFor(plan: PlanId): string | undefined {
  const e = env();
  return { commerce: e.STRIPE_PRICE_ID, course: e.STRIPE_PRICE_COURSE, bundle: e.STRIPE_PRICE_BUNDLE, circle: e.STRIPE_PRICE_CIRCLE }[plan] || undefined;
}

export function planForPrice(priceId: string | null | undefined): Plan | undefined {
  if (!priceId) return undefined;
  return PLANS.find((p) => priceIdFor(p.id) === priceId);
}

export const availablePlans = () => PLANS.filter((p) => priceIdFor(p.id));

export function discordRoleFor(ent: Entitlement): string | undefined {
  return { commerce: env().DISCORD_ROLE_ID, course: env().DISCORD_COURSE_ROLE_ID, circle: env().DISCORD_CIRCLE_ROLE_ID }[ent];
}

export const isCirclePrice = (priceId: string | null | undefined) => Boolean(priceId && priceId === env().STRIPE_PRICE_CIRCLE);
