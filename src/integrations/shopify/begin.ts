import { db, schema } from "@/db";
import { hasEntitlement } from "@/lib/billing/access";
import { randomToken } from "@/lib/crypto";
import { billingEnabled, env } from "@/lib/env";
import { authorizeUrl } from "./auth";

/** Where to send a signed-in member to connect `shop`: Shopify's approval page, or the plan page. */
export async function beginShopifyAuth(user: { id: string; email: string }, shop: string): Promise<URL> {
  const { APP_URL } = env();
  if (billingEnabled() && !(await hasEntitlement(user, "commerce"))) {
    return new URL("/subscription?locked=commerce", APP_URL);
  }
  const state = randomToken(24);
  await db.insert(schema.oauthStates).values({
    state,
    userId: user.id,
    provider: "shopify",
    meta: shop,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  return authorizeUrl(shop, state);
}
