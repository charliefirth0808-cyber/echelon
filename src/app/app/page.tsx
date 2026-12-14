import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { userEntitlements } from "@/lib/billing/access";
import { billingEnabled } from "@/lib/env";

// Sends members to the part of Echelon their plan includes. Shopify also opens this page (the
// app's App URL) when a store installs Echelon; those requests go to the Shopify install route.
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  if (typeof sp.shop === "string" && typeof sp.hmac === "string") {
    const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"));
    redirect(`/api/integrations/shopify/install?${qs.toString()}`);
  }
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!billingEnabled()) redirect("/dashboard");
  const { ents } = await userEntitlements(user);
  if (ents.has("commerce")) redirect("/dashboard");
  if (ents.has("course")) redirect("/course");
  redirect("/subscription");
}
