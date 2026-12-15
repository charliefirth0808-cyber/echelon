import { and, eq, gt } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { exchangeCode, normalizeShop, SHOPIFY_SCOPES, tokenColumns, verifyQueryHmac } from "@/integrations/shopify/auth";
import { registerWebhooks, shopInfo, syncShopifyStore } from "@/integrations/shopify/sync";
import { logActivity } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth/session";
import { env } from "@/lib/env";

export const maxDuration = 300;

export async function GET(req: Request) {
  const { APP_URL } = env();
  const fail = (reason: string) => NextResponse.redirect(new URL(`/stores?shopify=${reason}`, APP_URL));
  const url = new URL(req.url);
  const p = url.searchParams;
  const shop = normalizeShop(p.get("shop"));
  const code = p.get("code");
  const state = p.get("state");
  if (!shop || !code || !state) return fail("bad_request");
  if (!verifyQueryHmac(p)) return fail("bad_signature");

  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", APP_URL));

  const [row] = await db
    .delete(schema.oauthStates)
    .where(
      and(
        eq(schema.oauthStates.state, state),
        eq(schema.oauthStates.provider, "shopify"),
        eq(schema.oauthStates.userId, user.id),
        gt(schema.oauthStates.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!row || row.meta !== shop) return fail("expired");

  let token;
  try {
    token = await exchangeCode(shop, code);
  } catch {
    return fail("token_failed");
  }
  const granted = new Set(token.scope.split(",").map((s) => s.trim()));
  // write_* implies read_*
  const missing = SHOPIFY_SCOPES.filter((s) => !granted.has(s) && !granted.has(s.replace("read_", "write_")));
  if (missing.length) return fail("missing_scopes");

  const [store] = await db
    .insert(schema.stores)
    .values({ userId: user.id, platform: "shopify", externalId: shop, name: shop.replace(".myshopify.com", ""), status: "syncing", ...tokenColumns(token) })
    .onConflictDoUpdate({
      target: [schema.stores.userId, schema.stores.platform, schema.stores.externalId],
      set: { status: "syncing", lastError: null, ...tokenColumns(token) },
    })
    .returning();

  try {
    const info = await shopInfo(store.id);
    await db.update(schema.stores).set({ name: info.name, currency: info.currencyCode }).where(eq(schema.stores.id, store.id));
    await registerWebhooks(store.id, `${APP_URL}/api/webhooks/shopify`);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Setup failed";
    await db.update(schema.stores).set({ status: "error", lastError: message }).where(eq(schema.stores.id, store.id));
    return fail("setup_failed");
  }
  await logActivity(user.id, "store.connected", `Connected Shopify store ${shop}`, { storeId: store.id });
  after(() => syncShopifyStore(store.id));
  return NextResponse.redirect(new URL("/stores?shopify=connected", APP_URL));
}
