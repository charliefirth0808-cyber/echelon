"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { rateLimit } from "@/lib/auth/rate-limit";
import { requireUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { syncAdAccount } from "@/lib/ads/connect";
import { todayFor } from "@/lib/ads/store";
import { AD_PLATFORMS, parseCents, parseCount } from "@/lib/ads/verdict";
import { addDays, formatYMD, parseYMD } from "@/lib/dates";

const BASE = "/keep-or-kill";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function auth() {
  const user = await requireUser();
  await requirePaidAccess();
  return user;
}

/** Back to the page the form was on (only ever inside the Ad Tracker), with a short status. */
function back(form: FormData, msg: string): never {
  const b = String(form.get("back") ?? "");
  const path = b === BASE || b.startsWith(`${BASE}/`) || b.startsWith(`${BASE}?`) ? b : BASE;
  redirect(`${path}${path.includes("?") ? "&" : "?"}msg=${msg}`);
}

async function ownAd(userId: string, id: string) {
  if (!UUID.test(id)) return undefined;
  const [ad] = await db.select().from(schema.ads).where(and(eq(schema.ads.id, id), eq(schema.ads.userId, userId)));
  return ad;
}

/** Name, platform, product and margin, shared by "add" and "edit". Null when something is off. */
async function adFields(userId: string, form: FormData) {
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  const platform = String(form.get("platform") ?? "");
  if (!name || !AD_PLATFORMS.some((p) => p.value === platform)) return null;
  let productId: string | null = null;
  let storeId: string | null = null;
  const pid = String(form.get("productId") ?? "");
  if (pid) {
    if (!UUID.test(pid)) return null;
    const [p] = await db
      .select({ id: schema.products.id, storeId: schema.products.storeId })
      .from(schema.products)
      .where(and(eq(schema.products.id, pid), eq(schema.products.userId, userId)));
    if (!p) return null;
    productId = p.id;
    storeId = p.storeId;
  }
  let marginPct: number | null = null;
  const m = String(form.get("margin") ?? "").replace(/[%\s]/g, "");
  if (m !== "") {
    const n = Number(m);
    if (!Number.isFinite(n) || n < 1 || n > 99) return null;
    marginPct = Math.round(n);
  }
  return { name, platform, productId, storeId, marginPct };
}

/** One day's spend, orders and sales. A day up to tomorrow is allowed, so a time zone edge never rejects "today". */
function dayNumbers(form: FormData, tz: string) {
  const day = String(form.get("day") ?? "");
  const ymd = parseYMD(day);
  const spendCents = parseCents(form.get("spend"));
  const orders = parseCount(form.get("orders") || "0");
  const revenueCents = parseCents(form.get("sales") || "0");
  if (!ymd || spendCents == null || orders == null || revenueCents == null) return null;
  if (day > formatYMD(addDays(parseYMD(todayFor(tz))!, 1)) || day < "2015-01-01") return null;
  return { day, spendCents, orders, revenueCents };
}

async function upsertDay(userId: string, adId: string, n: { day: string; spendCents: number; orders: number; revenueCents: number }) {
  await db
    .insert(schema.adEntries)
    .values({ adId, userId, ...n })
    .onConflictDoUpdate({ target: [schema.adEntries.adId, schema.adEntries.day], set: { spendCents: n.spendCents, orders: n.orders, revenueCents: n.revenueCents } });
}

export async function addAd(form: FormData) {
  const user = await auth();
  const fields = await adFields(user.id, form);
  if (!fields) back(form, "invalid");
  // The first numbers are optional: an ad can be added before it has spent anything.
  const hasNumbers = String(form.get("spend") ?? "").trim() !== "";
  const numbers = hasNumbers ? dayNumbers(form, user.timezone) : null;
  if (hasNumbers && !numbers) back(form, "invalid");
  const [ad] = await db.insert(schema.ads).values({ userId: user.id, ...fields }).returning({ id: schema.ads.id });
  if (numbers) await upsertDay(user.id, ad.id, numbers);
  back(form, "added");
}

export async function saveAd(form: FormData) {
  const user = await auth();
  const ad = await ownAd(user.id, String(form.get("id") ?? ""));
  if (!ad) back(form, "invalid");
  const fields = await adFields(user.id, form);
  if (!fields) back(form, "invalid");
  await db.update(schema.ads).set(fields).where(eq(schema.ads.id, ad.id));
  back(form, "saved");
}

export async function logNumbers(form: FormData) {
  const user = await auth();
  const ad = await ownAd(user.id, String(form.get("adId") ?? ""));
  const numbers = dayNumbers(form, user.timezone);
  if (!ad || !numbers) back(form, "invalid");
  // A connected account owns its ads' numbers: typed ones would be replaced on the next pull.
  if (ad.adAccountId) back(form, "synced");
  await upsertDay(user.id, ad.id, numbers);
  back(form, "logged");
}

export async function deleteEntry(form: FormData) {
  const user = await auth();
  const id = String(form.get("id") ?? "");
  if (UUID.test(id)) await db.delete(schema.adEntries).where(and(eq(schema.adEntries.id, id), eq(schema.adEntries.userId, user.id)));
  back(form, "removed");
}

/** "I turned this ad off" and back on again. A stopped ad keeps its numbers and leaves the verdict counts. */
export async function setStopped(form: FormData) {
  const user = await auth();
  const ad = await ownAd(user.id, String(form.get("id") ?? ""));
  if (!ad) back(form, "invalid");
  const stop = form.get("stop") === "true";
  await db.update(schema.ads).set({ stoppedAt: stop ? new Date() : null }).where(eq(schema.ads.id, ad.id));
  back(form, stop ? "stopped" : "running");
}

export async function deleteAd(form: FormData) {
  const user = await auth();
  const ad = await ownAd(user.id, String(form.get("id") ?? ""));
  if (ad) await db.delete(schema.ads).where(eq(schema.ads.id, ad.id));
  redirect(`${BASE}?msg=deleted`);
}

// ---- Connected ad accounts ----

async function ownAccount(userId: string, id: string) {
  if (!UUID.test(id)) return undefined;
  const [a] = await db
    .select({ id: schema.adAccounts.id, enabled: schema.adAccounts.enabled })
    .from(schema.adAccounts)
    .where(and(eq(schema.adAccounts.id, id), eq(schema.adAccounts.userId, userId)));
  return a;
}

/** Pull now, at most 12 times an hour per member, so nobody runs Echelon's app into the platform's limits. */
async function pull(userId: string, accountId: string, form: FormData): Promise<never> {
  if (!rateLimit(`ads-sync:${userId}`, 12, 60 * 60 * 1000).ok) back(form, "acct_limited");
  back(form, (await syncAdAccount(accountId)) ? "acct_synced" : "acct_sync_failed");
}

export async function syncAccount(form: FormData) {
  const user = await auth();
  const a = await ownAccount(user.id, String(form.get("id") ?? ""));
  if (!a) back(form, "invalid");
  await pull(user.id, a.id, form);
}

/** Switch pulling on or off for one account. Switching it on pulls straight away. */
export async function setAccountEnabled(form: FormData) {
  const user = await auth();
  const a = await ownAccount(user.id, String(form.get("id") ?? ""));
  if (!a) back(form, "invalid");
  const on = form.get("on") === "true";
  await db.update(schema.adAccounts).set({ enabled: on }).where(eq(schema.adAccounts.id, a.id));
  if (!on) back(form, "acct_paused");
  await pull(user.id, a.id, form);
}

/** Forgets the account and its access. Its ads and numbers stay, as typed-in ads. */
export async function disconnectAccount(form: FormData) {
  const user = await auth();
  const a = await ownAccount(user.id, String(form.get("id") ?? ""));
  if (a) await db.delete(schema.adAccounts).where(eq(schema.adAccounts.id, a.id));
  back(form, "acct_removed");
}
