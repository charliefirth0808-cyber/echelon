import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";

export const SHOPIFY_API_VERSION = "2026-10";
export const SHOPIFY_SCOPES = ["read_orders", "read_products", "read_customers", "read_inventory"];

const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/** Accepts "my-store", "my-store.myshopify.com" or a full admin URL; returns the shop domain or null. */
export function normalizeShop(input: string | null | undefined): string | null {
  if (!input) return null;
  let s = input.trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "").split("/")[0];
  const adminMatch = input.toLowerCase().match(/admin\.shopify\.com\/store\/([a-z0-9-]+)/);
  if (adminMatch) s = adminMatch[1];
  if (!s.includes(".")) s = `${s}.myshopify.com`;
  return SHOP_RE.test(s) ? s : null;
}

const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Verifies the hmac Shopify adds to redirect and app-URL query strings. */
export function verifyQueryHmac(params: URLSearchParams): boolean {
  const hmac = params.get("hmac");
  const secret = env().SHOPIFY_CLIENT_SECRET;
  if (!hmac || !secret) return false;
  const msg = [...params.entries()]
    .filter(([k]) => k !== "hmac" && k !== "signature")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return safeEq(createHmac("sha256", secret).update(msg).digest("hex"), hmac);
}

/** Verifies X-Shopify-Hmac-Sha256 on a webhook's raw body. */
export function verifyWebhookHmac(rawBody: string, header: string | null): boolean {
  const secret = env().SHOPIFY_CLIENT_SECRET;
  if (!header || !secret) return false;
  return safeEq(createHmac("sha256", secret).update(rawBody, "utf8").digest("base64"), header);
}

export function authorizeUrl(shop: string, state: string) {
  const { SHOPIFY_CLIENT_ID, APP_URL } = env();
  const url = new URL(`https://${shop}/admin/oauth/authorize`);
  url.search = new URLSearchParams({
    client_id: SHOPIFY_CLIENT_ID!,
    scope: SHOPIFY_SCOPES.join(","),
    redirect_uri: `${APP_URL}/api/integrations/shopify/callback`,
    state,
  }).toString();
  return url;
}

interface TokenResponse {
  access_token: string;
  scope: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
}

async function tokenRequest(shop: string, body: Record<string, string>): Promise<TokenResponse> {
  const { SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET } = env();
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: SHOPIFY_CLIENT_ID!, client_secret: SHOPIFY_CLIENT_SECRET!, ...body }),
    cache: "no-store",
  });
  if (!res.ok) {
    const err = new Error(`Shopify token request failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as TokenResponse;
}

/** Exchanges an authorization code for an expiring offline token pair (required for new apps). */
export const exchangeCode = (shop: string, code: string) => tokenRequest(shop, { code, expiring: "1" });

export function tokenColumns(t: TokenResponse) {
  const key = env().ENCRYPTION_KEY;
  return {
    accessTokenEnc: encrypt(t.access_token, key),
    refreshTokenEnc: t.refresh_token ? encrypt(t.refresh_token, key) : null,
    tokenExpiresAt: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
    scopes: t.scope,
  };
}

export class ReauthRequired extends Error {}

/**
 * Returns a usable access token for a Shopify store, refreshing it first when it is about to
 * expire. The row lock makes sure two syncs never spend the same refresh token: Shopify retires
 * a refresh token once it has been used.
 */
export async function getAccessToken(storeId: string, force = false): Promise<{ shop: string; token: string }> {
  const key = env().ENCRYPTION_KEY;
  return db.transaction(async (tx) => {
    const rows = await tx.execute(
      sql`select external_id, access_token_enc, refresh_token_enc, token_expires_at
          from stores where id = ${storeId} and platform = 'shopify' for update`,
    );
    const row = rows.rows[0] as
      | { external_id: string; access_token_enc: string | null; refresh_token_enc: string | null; token_expires_at: Date | null }
      | undefined;
    if (!row || !row.access_token_enc) throw new ReauthRequired("Store isn't connected");
    const shop = row.external_id;
    const expiresAt = row.token_expires_at ? new Date(row.token_expires_at) : null;
    const stale = force || (expiresAt !== null && expiresAt.getTime() - Date.now() < 5 * 60 * 1000);
    if (!stale) return { shop, token: decrypt(row.access_token_enc, key) };
    if (!row.refresh_token_enc) throw new ReauthRequired("Shopify access expired");
    let fresh: TokenResponse;
    try {
      fresh = await tokenRequest(shop, { grant_type: "refresh_token", refresh_token: decrypt(row.refresh_token_enc, key) });
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 400 || status === 401) throw new ReauthRequired("Shopify access expired");
      throw e;
    }
    await tx
      .update(schema.stores)
      .set(tokenColumns(fresh))
      .where(and(eq(schema.stores.id, storeId), eq(schema.stores.platform, "shopify")));
    return { shop, token: fresh.access_token };
  });
}
