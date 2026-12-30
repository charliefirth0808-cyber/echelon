import { and, eq, gt } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { adsEnabled, exchangeCode, saveGrant, syncAdAccount } from "@/lib/ads/connect";
import { isAdPlatform, SYNC_PLATFORMS } from "@/lib/ads/platforms";
import { logActivity } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth/session";
import { env } from "@/lib/env";

export const maxDuration = 300;

// Where Meta or TikTok sends the member back after they approve (or decline) access to their ad accounts.
export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  if (!isAdPlatform(platform)) return new NextResponse("Not found", { status: 404 });
  const { APP_URL } = env();
  const back = (msg: string) => NextResponse.redirect(new URL(`/keep-or-kill?msg=${msg}`, APP_URL));
  const p = new URL(req.url).searchParams;
  if (p.get("error")) return back("acct_declined");
  const code = platform === "tiktok" ? p.get("auth_code") : p.get("code");
  const state = p.get("state");
  if (!code || !state) return back("acct_bad");
  if (!adsEnabled(platform)) return back("acct_off");

  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", APP_URL));

  const [row] = await db
    .delete(schema.oauthStates)
    .where(and(eq(schema.oauthStates.state, state), eq(schema.oauthStates.provider, `ads:${platform}`), eq(schema.oauthStates.userId, user.id), gt(schema.oauthStates.expiresAt, new Date())))
    .returning();
  if (!row) return back("acct_expired");

  let grant;
  try {
    grant = await exchangeCode(platform, code);
  } catch {
    return back("acct_failed");
  }
  if (!grant.accounts.length) return back("acct_none");
  const saved = await saveGrant(user.id, platform, grant);
  const on = saved.filter((a) => a.enabled);
  await logActivity(user.id, "ads.connected", `Connected ${saved.length} ${SYNC_PLATFORMS.find((x) => x.id === platform)!.name} ad account${saved.length === 1 ? "" : "s"}`);
  after(async () => {
    for (const a of on) await syncAdAccount(a.id);
  });
  return back(on.length ? "acct_connected" : "acct_pick");
}
