import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { entitlementsOf, getSubscription } from "@/lib/billing/access";
import { billingEnabled } from "@/lib/env";

// Sends members to the part of Echelon their plan includes.
export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!billingEnabled()) redirect("/dashboard");
  const ents = entitlementsOf(await getSubscription(user.id));
  if (ents.has("commerce")) redirect("/dashboard");
  if (ents.has("course")) redirect("/course");
  redirect("/subscription");
}
