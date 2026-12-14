import { and, eq, gt, ne } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { grantCurrentRoles } from "@/lib/billing/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { discordEnabled, env } from "@/lib/env";

const back = (result: string) => NextResponse.redirect(new URL(`/settings?discord=${result}`, env().APP_URL));

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", env().APP_URL));
  if (!discordEnabled()) return back("not_configured");

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (req.nextUrl.searchParams.get("error")) return back("cancelled");
  if (!code || !state) return back("invalid");

  // State must exist, belong to this user, be unexpired, and is single-use.
  const [row] = await db
    .delete(schema.oauthStates)
    .where(
      and(
        eq(schema.oauthStates.state, state),
        eq(schema.oauthStates.userId, user.id),
        eq(schema.oauthStates.provider, "discord"),
        gt(schema.oauthStates.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!row) return back("expired");

  const { DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, APP_URL } = env();
  try {
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID!,
        client_secret: DISCORD_CLIENT_SECRET!,
        grant_type: "authorization_code",
        code,
        redirect_uri: `${APP_URL}/api/auth/discord/callback`,
      }),
    });
    if (!tokenRes.ok) throw new Error(`token exchange ${tokenRes.status}`);
    const { access_token } = (await tokenRes.json()) as { access_token: string };

    const meRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!meRes.ok) throw new Error(`users/@me ${meRes.status}`);
    const me = (await meRes.json()) as { id: string; username: string; global_name?: string | null };

    const taken = await db.query.users.findFirst({
      where: and(eq(schema.users.discordId, me.id), ne(schema.users.id, user.id)),
    });
    if (taken) return back("already_linked");

    await db
      .update(schema.users)
      .set({ discordId: me.id, discordUsername: me.username, updatedAt: new Date() })
      .where(eq(schema.users.id, user.id));
    await logActivity(user.id, "discord.linked", `Discord account @${me.username} linked`);
    await grantCurrentRoles(user);
    return back("linked");
  } catch (e) {
    console.error("[discord] link failed", e);
    await logActivity(user.id, "discord.link_failed", "Discord linking failed. Try again.", { level: "error" });
    return back("failed");
  }
}
