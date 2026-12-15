import { and, eq, gt } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { exchangeCode, tokenColumns } from "@/integrations/ebay/auth";
import { ebayIdentity, syncEbayStore } from "@/integrations/ebay/sync";
import { logActivity } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth/session";
import { env } from "@/lib/env";

export const maxDuration = 300;

// eBay sends the member here (the RuName's "auth accepted URL") after they approve access.
export async function GET(req: Request) {
  const { APP_URL } = env();
  const fail = (reason: string) => NextResponse.redirect(new URL(`/stores?ebay=${reason}`, APP_URL));
  const p = new URL(req.url).searchParams;
  if (p.get("error")) return fail("declined");
  const code = p.get("code");
  const state = p.get("state");
  if (!code || !state) return fail("bad_request");
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", APP_URL));
  const [row] = await db
    .delete(schema.oauthStates)
    .where(and(eq(schema.oauthStates.state, state), eq(schema.oauthStates.provider, "ebay"), eq(schema.oauthStates.userId, user.id), gt(schema.oauthStates.expiresAt, new Date())))
    .returning();
  if (!row) return fail("expired");

  let token;
  try {
    token = await exchangeCode(code);
  } catch {
    return fail("token_failed");
  }
  // Store under a temporary id until we know which eBay account this is.
  const tempId = `pending:${state}`;
  const [temp] = await db
    .insert(schema.stores)
    .values({ userId: user.id, platform: "ebay", externalId: tempId, name: "eBay", status: "syncing", ...tokenColumns(token) })
    .returning();
  let who;
  try {
    who = await ebayIdentity(temp.id);
  } catch {
    await db.delete(schema.stores).where(eq(schema.stores.id, temp.id));
    return fail("setup_failed");
  }
  // Reconnecting the same eBay account updates the existing store instead of adding a second one.
  const [existing] = await db
    .select({ id: schema.stores.id })
    .from(schema.stores)
    .where(and(eq(schema.stores.userId, user.id), eq(schema.stores.platform, "ebay"), eq(schema.stores.externalId, who.userId)));
  let storeId = temp.id;
  if (existing) {
    await db.update(schema.stores).set({ status: "connected", lastError: null, name: who.username, ...tokenColumns(token) }).where(eq(schema.stores.id, existing.id));
    await db.delete(schema.stores).where(eq(schema.stores.id, temp.id));
    storeId = existing.id;
  } else {
    await db.update(schema.stores).set({ externalId: who.userId, name: who.username }).where(eq(schema.stores.id, temp.id));
  }
  await logActivity(user.id, "store.connected", `Connected eBay account ${who.username}`, { storeId });
  after(() => syncEbayStore(storeId));
  return NextResponse.redirect(new URL("/stores?ebay=connected", APP_URL));
}
