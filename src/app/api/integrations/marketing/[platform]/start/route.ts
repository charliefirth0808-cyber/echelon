import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { adsEnabled, authorizeUrl } from "@/lib/ads/connect";
import { isAdPlatform } from "@/lib/ads/platforms";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getCurrentUser } from "@/lib/auth/session";
import { hasEntitlement } from "@/lib/billing/access";
import { randomToken } from "@/lib/crypto";
import { billingEnabled, env } from "@/lib/env";
import { isSameOrigin } from "@/lib/same-origin";

// Form POST from the Ad Tracker: sends the member to Meta's or TikTok's own approval page.
export async function POST(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const { platform } = await params;
  if (!isAdPlatform(platform)) return new NextResponse("Not found", { status: 404 });
  const { APP_URL } = env();
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", APP_URL), 303);
  const back = (msg: string) => NextResponse.redirect(new URL(`/keep-or-kill?msg=${msg}`, APP_URL), 303);
  if (!adsEnabled(platform)) return back("acct_off");
  if (billingEnabled() && !(await hasEntitlement(user, "commerce"))) return NextResponse.redirect(new URL("/subscription?locked=commerce", APP_URL), 303);
  if (!rateLimit(`ads-start:${user.id}`, 20, 60 * 60 * 1000).ok) return back("acct_limited");
  const state = randomToken(24);
  await db.insert(schema.oauthStates).values({ state, userId: user.id, provider: `ads:${platform}`, expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  return NextResponse.redirect(authorizeUrl(platform, state), 303);
}
