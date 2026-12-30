import "server-only";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { addDays, formatYMD, localYMD } from "@/lib/dates";
import { env, metaAdsEnabled, tiktokAdsEnabled } from "@/lib/env";
import { metaDayRows, tiktokDayRows, type AdPlatform, type DayRow, type MetaInsight, type TikTokReportRow } from "./platforms";

// Connecting a Meta or TikTok ad account and pulling its ads' daily spend, purchases and sales.
// Each platform works only once Echelon's own developer app keys for it are set (see .env.example).

const GRAPH = "https://graph.facebook.com/v26.0";
const TIKTOK = "https://business-api.tiktok.com/open_api/v1.3";
/** Days pulled on every sync. Recent days change as late purchases are credited, so they are re-read each time. TikTok allows 30 at most. */
export const SYNC_DAYS = 28;
const MAX_ACCOUNTS = 50;
const MAX_PAGES = 40;

export const adsEnabled = (p: AdPlatform) => (p === "meta" ? metaAdsEnabled() : tiktokAdsEnabled());
export const callbackUrl = (p: AdPlatform) => `${env().APP_URL}/api/integrations/marketing/${p}/callback`;

export function authorizeUrl(p: AdPlatform, state: string) {
  const { META_APP_ID, TIKTOK_APP_ID } = env();
  if (p === "meta") {
    const url = new URL("https://www.facebook.com/v26.0/dialog/oauth");
    url.search = new URLSearchParams({ client_id: META_APP_ID!, redirect_uri: callbackUrl(p), state, scope: "ads_read" }).toString();
    return url;
  }
  const url = new URL("https://business-api.tiktok.com/portal/auth");
  url.search = new URLSearchParams({ app_id: TIKTOK_APP_ID!, state, redirect_uri: callbackUrl(p) }).toString();
  return url;
}

class AdApiError extends Error {
  constructor(
    message: string,
    readonly reauth = false,
  ) {
    super(message);
  }
}

async function call(url: URL | string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(30_000) });
  const body = await res.json().catch(() => null);
  return { res, body };
}

async function graph(path: string, params: Record<string, string>, token?: string) {
  const url = new URL(GRAPH + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const { res, body } = await call(url, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
  if (!res.ok || !body || body.error) {
    const e = body?.error;
    // 190 is Meta's code for a token that expired or was revoked.
    throw new AdApiError(e?.message ? `Meta: ${String(e.message).slice(0, 200)}` : `Meta answered ${res.status}`, e?.code === 190);
  }
  return body;
}

async function graphAll<T>(path: string, params: Record<string, string>, token: string): Promise<T[]> {
  const rows: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await graph(path, after ? { ...params, after } : params, token);
    rows.push(...((body.data ?? []) as T[]));
    after = body.paging?.next ? body.paging?.cursors?.after : undefined;
    if (!after) break;
  }
  return rows;
}

async function tiktok(path: string, params: Record<string, unknown>, token: string) {
  const url = new URL(TIKTOK + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
  const { res, body } = await call(url, { headers: { "Access-Token": token } });
  if (!res.ok || !body || body.code !== 0) {
    // 40104 and 40105 are TikTok's codes for a missing or revoked token.
    throw new AdApiError(body?.message ? `TikTok: ${String(body.message).slice(0, 200)}` : `TikTok answered ${res.status}`, body?.code === 40104 || body?.code === 40105);
  }
  return body.data ?? {};
}

async function tiktokAll<T>(path: string, params: Record<string, unknown>, token: string): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await tiktok(path, { ...params, page, page_size: 1000 }, token);
    rows.push(...((data.list ?? []) as T[]));
    if (page >= Number(data.page_info?.total_page ?? 1)) break;
  }
  return rows;
}

export interface Grant {
  token: string;
  expiresAt: Date | null;
  accounts: { externalId: string; name: string; currency: string }[];
}

/** Swaps the code from the platform's approval page for a long-lived token and the ad accounts it can read. */
export async function exchangeCode(p: AdPlatform, code: string): Promise<Grant> {
  const { META_APP_ID, META_APP_SECRET, TIKTOK_APP_ID, TIKTOK_APP_SECRET } = env();
  if (p === "meta") {
    const app = { client_id: META_APP_ID!, client_secret: META_APP_SECRET! };
    const short = await graph("/oauth/access_token", { ...app, redirect_uri: callbackUrl(p), code });
    // The first token lasts about an hour; this one lasts about 60 days.
    const long = await graph("/oauth/access_token", { ...app, grant_type: "fb_exchange_token", fb_exchange_token: short.access_token });
    const token = String(long.access_token);
    const list = await graphAll<{ account_id?: string; name?: string; currency?: string }>("/me/adaccounts", { fields: "account_id,name,currency", limit: "100" }, token);
    return {
      token,
      expiresAt: long.expires_in ? new Date(Date.now() + Number(long.expires_in) * 1000) : null,
      accounts: list.filter((a) => a.account_id).map((a) => ({ externalId: String(a.account_id), name: a.name || `Ad account ${a.account_id}`, currency: a.currency || "USD" })),
    };
  }
  const { res, body } = await call(`${TIKTOK}/oauth2/access_token/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: TIKTOK_APP_ID, secret: TIKTOK_APP_SECRET, auth_code: code }),
  });
  if (!res.ok || body?.code !== 0 || !body.data?.access_token) throw new AdApiError(`TikTok token request failed (${res.status})`);
  const token = String(body.data.access_token);
  const ids = ((body.data.advertiser_ids ?? []) as unknown[]).map(String).slice(0, MAX_ACCOUNTS);
  // Names are a nicety: the accounts still connect if this lookup fails.
  let info: { advertiser_id?: string | number; name?: string; currency?: string }[] = [];
  try {
    if (ids.length) info = (await tiktok("/advertiser/info/", { advertiser_ids: ids, fields: ["advertiser_id", "name", "currency"] }, token)).list ?? [];
  } catch {}
  return {
    token, // TikTok's long-term token has no expiry date
    expiresAt: null,
    accounts: ids.map((id) => {
      const i = info.find((x) => String(x.advertiser_id) === id);
      return { externalId: id, name: i?.name || `TikTok ad account ${id}`, currency: i?.currency || "USD" };
    }),
  };
}

/** Stores the accounts a sign-in granted. One account starts pulling at once; several wait for the member to pick. */
export async function saveGrant(userId: string, p: AdPlatform, g: Grant) {
  const accessTokenEnc = encrypt(g.token, env().ENCRYPTION_KEY);
  const fresh = { accessTokenEnc, tokenExpiresAt: g.expiresAt, status: "connected", lastError: null };
  const enabled = g.accounts.length === 1;
  return db
    .insert(schema.adAccounts)
    .values(g.accounts.slice(0, MAX_ACCOUNTS).map((a) => ({ userId, platform: p, ...a, enabled, ...fresh })))
    // Reconnecting keeps each account's on/off choice.
    .onConflictDoUpdate({ target: [schema.adAccounts.userId, schema.adAccounts.platform, schema.adAccounts.externalId], set: { ...fresh, name: sql`excluded.name`, currency: sql`excluded.currency` } })
    .returning({ id: schema.adAccounts.id, enabled: schema.adAccounts.enabled });
}

async function fetchDays(p: AdPlatform, externalId: string, token: string, since: string, until: string): Promise<DayRow[]> {
  if (p === "meta") {
    const base = { level: "ad", time_increment: "1", time_range: JSON.stringify({ since, until }), limit: "500" };
    // Two calls on purpose: Meta has returned zero spend on daily ad rows when purchase fields were asked for in the same call.
    const [spend, actions] = await Promise.all([
      graphAll<MetaInsight>(`/act_${externalId}/insights`, { ...base, fields: "ad_id,ad_name,spend" }, token),
      graphAll<MetaInsight>(`/act_${externalId}/insights`, { ...base, fields: "ad_id,actions,action_values" }, token),
    ]);
    return metaDayRows(spend, actions);
  }
  const list = await tiktokAll<TikTokReportRow>(
    "/report/integrated/get/",
    { advertiser_id: externalId, report_type: "BASIC", data_level: "AUCTION_AD", dimensions: ["ad_id", "stat_time_day"], metrics: ["ad_name", "spend", "complete_payment", "total_complete_payment_rate"], start_date: since, end_date: until },
    token,
  );
  return tiktokDayRows(list);
}

/** Which ads are switched on at the platform. Null when it can't be read: the numbers still sync without it. */
async function fetchRunning(p: AdPlatform, externalId: string, token: string): Promise<Map<string, boolean> | null> {
  try {
    if (p === "meta") {
      const rows = await graphAll<{ id?: string; effective_status?: string }>(`/act_${externalId}/ads`, { fields: "id,effective_status", limit: "500" }, token);
      return new Map(rows.map((r) => [String(r.id), r.effective_status === "ACTIVE"]));
    }
    const rows = await tiktokAll<{ ad_id?: string | number; operation_status?: string }>("/ad/get/", { advertiser_id: externalId, fields: ["ad_id", "operation_status"] }, token);
    return new Map(rows.map((r) => [String(r.ad_id), r.operation_status === "ENABLE"]));
  } catch {
    return null;
  }
}

const chunks = <T>(list: T[], size = 500) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Pulls one account's last SYNC_DAYS days into the Ad Tracker. Never throws: a failure is stored on the account. */
export async function syncAdAccount(id: string): Promise<boolean> {
  const [acct] = await db.select().from(schema.adAccounts).where(eq(schema.adAccounts.id, id));
  if (!acct || !acct.enabled) return false;
  const platform = acct.platform as AdPlatform;
  try {
    if (acct.tokenExpiresAt && acct.tokenExpiresAt.getTime() < Date.now()) throw new AdApiError("Access ran out. Connect again.", true);
    const token = decrypt(acct.accessTokenEnc, env().ENCRYPTION_KEY);
    const today = localYMD(new Date(), "UTC");
    const [rows, running] = await Promise.all([
      fetchDays(platform, acct.externalId, token, formatYMD(addDays(today, -(SYNC_DAYS - 1))), formatYMD(today)),
      fetchRunning(platform, acct.externalId, token),
    ]);

    const names = new Map(rows.map((r) => [r.externalId, r.name]));
    const adIds = new Map<string, string>();
    for (const part of chunks([...names])) {
      // Ads left behind by an earlier disconnect of this account are taken back, not duplicated.
      await db
        .update(schema.ads)
        .set({ adAccountId: acct.id })
        .where(and(eq(schema.ads.userId, acct.userId), eq(schema.ads.platform, platform), isNull(schema.ads.adAccountId), inArray(schema.ads.externalId, part.map(([externalId]) => externalId))));
      const saved = await db
        .insert(schema.ads)
        .values(part.map(([externalId, name]) => ({ userId: acct.userId, adAccountId: acct.id, externalId, platform, name: (name || `Ad ${externalId}`).slice(0, 80) })))
        .onConflictDoUpdate({ target: [schema.ads.adAccountId, schema.ads.externalId], set: { name: sql`excluded.name` } })
        .returning({ id: schema.ads.id, externalId: schema.ads.externalId });
      for (const a of saved) adIds.set(a.externalId!, a.id);
    }
    for (const part of chunks(rows)) {
      await db
        .insert(schema.adEntries)
        .values(part.map((r) => ({ adId: adIds.get(r.externalId)!, userId: acct.userId, day: r.day, spendCents: r.spendCents, orders: r.orders, revenueCents: r.revenueCents })))
        .onConflictDoUpdate({ target: [schema.adEntries.adId, schema.adEntries.day], set: { spendCents: sql`excluded.spend_cents`, orders: sql`excluded.orders`, revenueCents: sql`excluded.revenue_cents` } });
    }
    if (running) {
      const mine = eq(schema.ads.adAccountId, acct.id);
      const on = [...running].filter(([, r]) => r).map(([k]) => k);
      const off = [...running].filter(([, r]) => !r).map(([k]) => k);
      for (const part of chunks(on, 1000)) await db.update(schema.ads).set({ stoppedAt: null }).where(and(mine, inArray(schema.ads.externalId, part), isNotNull(schema.ads.stoppedAt)));
      for (const part of chunks(off, 1000)) await db.update(schema.ads).set({ stoppedAt: new Date() }).where(and(mine, inArray(schema.ads.externalId, part), isNull(schema.ads.stoppedAt)));
    }
    await db.update(schema.adAccounts).set({ status: "connected", lastSyncedAt: new Date(), lastError: null }).where(eq(schema.adAccounts.id, acct.id));
    return true;
  } catch (e) {
    const reauth = e instanceof AdApiError && e.reauth;
    const message = e instanceof Error ? e.message.slice(0, 300) : "Sync failed";
    await db.update(schema.adAccounts).set({ status: reauth ? "needs_reauth" : "error", lastError: message }).where(eq(schema.adAccounts.id, acct.id));
    return false;
  }
}

/** Every account that is switched on and still has access. The daily job runs through these. */
export async function syncableAdAccounts() {
  return db
    .select({ id: schema.adAccounts.id })
    .from(schema.adAccounts)
    .where(and(eq(schema.adAccounts.enabled, true), inArray(schema.adAccounts.status, ["connected", "error"])));
}
