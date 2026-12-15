import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";

export const EBAY_API = "https://api.ebay.com";
export const EBAY_SCOPES = [
  "https://api.ebay.com/oauth/api_scope",
  "https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly",
  "https://api.ebay.com/oauth/api_scope/sell.finances",
  "https://api.ebay.com/oauth/api_scope/commerce.identity.readonly",
];

export class EbayReauthRequired extends Error {}

export function authorizeUrl(state: string) {
  const { EBAY_CLIENT_ID, EBAY_RUNAME } = env();
  const url = new URL("https://auth.ebay.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: EBAY_CLIENT_ID!,
    redirect_uri: EBAY_RUNAME!,
    response_type: "code",
    scope: EBAY_SCOPES.join(" "),
    state,
    prompt: "login",
  }).toString();
  return url;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const { EBAY_CLIENT_ID, EBAY_CLIENT_SECRET } = env();
  const res = await fetch(`${EBAY_API}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${EBAY_CLIENT_ID}:${EBAY_CLIENT_SECRET}`).toString("base64")}`,
    },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  if (!res.ok) {
    const err = new Error(`eBay token request failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as TokenResponse;
}

export const exchangeCode = (code: string) =>
  tokenRequest({ grant_type: "authorization_code", code, redirect_uri: env().EBAY_RUNAME! });

/** Application token (no user), used to fetch eBay's notification public keys. */
let appToken: { token: string; until: number } | null = null;
export async function getAppToken() {
  if (appToken && appToken.until > Date.now() + 60_000) return appToken.token;
  const t = await tokenRequest({ grant_type: "client_credentials", scope: "https://api.ebay.com/oauth/api_scope" });
  appToken = { token: t.access_token, until: Date.now() + t.expires_in * 1000 };
  return t.access_token;
}

export function tokenColumns(t: TokenResponse) {
  const key = env().ENCRYPTION_KEY;
  return {
    accessTokenEnc: encrypt(t.access_token, key),
    tokenExpiresAt: new Date(Date.now() + t.expires_in * 1000),
    // eBay keeps the same refresh token (about 18 months); only replace it when a new one comes back.
    ...(t.refresh_token ? { refreshTokenEnc: encrypt(t.refresh_token, key) } : {}),
    scopes: EBAY_SCOPES.join(" "),
  };
}

/** A usable user access token for an eBay store, refreshed when it is about to expire. */
export async function getEbayToken(storeId: string, force = false): Promise<string> {
  const key = env().ENCRYPTION_KEY;
  return db.transaction(async (tx) => {
    const rows = await tx.execute(
      sql`select access_token_enc, refresh_token_enc, token_expires_at from stores where id = ${storeId} and platform = 'ebay' for update`,
    );
    const row = rows.rows[0] as { access_token_enc: string | null; refresh_token_enc: string | null; token_expires_at: Date | null } | undefined;
    if (!row?.refresh_token_enc) throw new EbayReauthRequired("eBay account isn't connected");
    const exp = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
    if (!force && row.access_token_enc && exp - Date.now() > 5 * 60 * 1000) return decrypt(row.access_token_enc, key);
    let fresh: TokenResponse;
    try {
      fresh = await tokenRequest({
        grant_type: "refresh_token",
        refresh_token: decrypt(row.refresh_token_enc, key),
        scope: EBAY_SCOPES.join(" "),
      });
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 400 || status === 401) throw new EbayReauthRequired("eBay asked to reconnect this account");
      throw e;
    }
    await tx.update(schema.stores).set(tokenColumns(fresh)).where(and(eq(schema.stores.id, storeId), eq(schema.stores.platform, "ebay")));
    return fresh.access_token;
  });
}
