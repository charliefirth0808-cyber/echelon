import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { randomToken } from "@/lib/crypto";
import { discordEnabled, env } from "@/lib/env";

export async function GET() {
  const user = await getCurrentUser();
  const { APP_URL, DISCORD_CLIENT_ID } = env();
  if (!user) return NextResponse.redirect(new URL("/login", APP_URL));
  if (!discordEnabled()) {
    return NextResponse.redirect(new URL("/settings?discord=not_configured", APP_URL));
  }
  const state = randomToken(24);
  await db.insert(schema.oauthStates).values({
    state,
    userId: user.id,
    provider: "discord",
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID!,
    response_type: "code",
    redirect_uri: `${APP_URL}/api/auth/discord/callback`,
    scope: "identify",
    state,
    prompt: "consent",
  }).toString();
  return NextResponse.redirect(url);
}
