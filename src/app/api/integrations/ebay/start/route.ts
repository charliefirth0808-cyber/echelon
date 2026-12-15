import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { authorizeUrl } from "@/integrations/ebay/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { hasEntitlement } from "@/lib/billing/access";
import { randomToken } from "@/lib/crypto";
import { billingEnabled, ebayEnabled, env } from "@/lib/env";
import { isSameOrigin } from "@/lib/same-origin";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const { APP_URL } = env();
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", APP_URL), 303);
  if (!ebayEnabled()) return NextResponse.redirect(new URL("/stores?ebay=not_configured", APP_URL), 303);
  if (billingEnabled() && !(await hasEntitlement(user, "commerce"))) {
    return NextResponse.redirect(new URL("/subscription?locked=commerce", APP_URL), 303);
  }
  const state = randomToken(24);
  await db.insert(schema.oauthStates).values({ state, userId: user.id, provider: "ebay", expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  return NextResponse.redirect(authorizeUrl(state), 303);
}
