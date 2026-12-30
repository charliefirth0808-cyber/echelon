import { NextResponse } from "next/server";
import { normalizeShop } from "@/integrations/shopify/auth";
import { beginShopifyAuth } from "@/integrations/shopify/begin";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { env, shopifyEnabled } from "@/lib/env";
import { isSameOrigin } from "@/lib/same-origin";

// Form POST from the Stores page: the member types their store address.
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const { APP_URL } = env();
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", APP_URL), 303);
  if (!shopifyEnabled()) return NextResponse.redirect(new URL("/stores?shopify=not_configured", APP_URL), 303);
  if (!rateLimit(`shopify-start:${user.id}`, 20, 60 * 60 * 1000).ok) {
    return NextResponse.redirect(new URL("/stores?shopify=rate_limited", APP_URL), 303);
  }
  const shop = normalizeShop(String((await req.formData()).get("shop") ?? ""));
  if (!shop) return NextResponse.redirect(new URL("/stores?shopify=bad_shop#platforms", APP_URL), 303);
  return NextResponse.redirect(await beginShopifyAuth(user, shop), 303);
}
