import { NextResponse } from "next/server";
import { normalizeShop, verifyQueryHmac } from "@/integrations/shopify/auth";
import { beginShopifyAuth } from "@/integrations/shopify/begin";
import { getCurrentUser } from "@/lib/auth/session";
import { env, shopifyEnabled } from "@/lib/env";

// Shopify opens the App URL (redirected here) when a store installs or opens Echelon from the
// Shopify side. The hmac proves the request came from Shopify.
export async function GET(req: Request) {
  const { APP_URL } = env();
  const url = new URL(req.url);
  const shop = normalizeShop(url.searchParams.get("shop"));
  if (!shopifyEnabled() || !shop) return NextResponse.redirect(new URL("/stores?shopify=bad_request", APP_URL));
  if (!verifyQueryHmac(url.searchParams)) return NextResponse.redirect(new URL("/stores?shopify=bad_signature", APP_URL));
  const user = await getCurrentUser();
  if (!user) {
    const back = `/api/integrations/shopify/install?${url.searchParams.toString()}`;
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(back)}`, APP_URL));
  }
  return NextResponse.redirect(await beginShopifyAuth(user, shop));
}
