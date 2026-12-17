"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { AD_FORMATS, buildScript } from "@/lib/insights/ad-templates";
import { normalizeHost } from "@/lib/competitors/fetch";
import { refreshOwnProfiles } from "@/lib/competitors/own";
import { scanCompetitor, storefrontHost } from "@/lib/competitors/store";

const str = (v: FormDataEntryValue | null, max: number) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s || null;
};
const url = (v: FormDataEntryValue | null) => {
  const s = str(v, 500);
  if (!s) return null;
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
};

async function auth() {
  const user = await requireUser();
  await requirePaidAccess();
  return user;
}

export async function addCompetitor(form: FormData) {
  const user = await auth();
  const name = str(form.get("name"), 80);
  if (!name) return;
  const link = url(form.get("url"));
  const [c] = await db.insert(schema.competitors).values({ userId: user.id, name, url: link }).returning();
  if (storefrontHost(c)) {
    await Promise.all([scanCompetitor(c), refreshOwnProfiles(user.id)]);
    redirect(`/competitors/${c.id}`);
  }
  revalidatePath("/competitors");
}

const lastScan = new Map<string, number>();

export async function rescanCompetitor(form: FormData) {
  const user = await auth();
  const id = String(form.get("id"));
  const [c] = await db.select().from(schema.competitors).where(and(eq(schema.competitors.id, id), eq(schema.competitors.userId, user.id)));
  if (!c) return;
  // A rescan reads several pages of someone else's site: at most once every 2 minutes per competitor.
  const last = Math.max(lastScan.get(id) ?? 0, c.lastScannedAt?.getTime() ?? 0);
  if (Date.now() - last < 120_000) redirect(`/competitors/${id}?error=wait`);
  lastScan.set(id, Date.now());
  const newHost = form.get("url") ? normalizeHost(String(form.get("url"))) : null;
  const target = newHost ? { ...c, domain: newHost, url: `https://${newHost}`, isShopify: null, lastScannedAt: null } : c;
  if (newHost) await db.update(schema.competitors).set({ domain: newHost, url: `https://${newHost}` }).where(eq(schema.competitors.id, id));
  await Promise.all([scanCompetitor(target), refreshOwnProfiles(user.id, true)]);
  revalidatePath(`/competitors/${id}`);
  revalidatePath("/competitors");
}

export async function deleteCompetitor(form: FormData) {
  const user = await auth();
  await db.delete(schema.competitors).where(and(eq(schema.competitors.id, String(form.get("id"))), eq(schema.competitors.userId, user.id)));
  revalidatePath("/competitors");
  if (form.get("back")) redirect("/competitors");
}

export async function addAd(form: FormData) {
  const user = await auth();
  const format = String(form.get("format") ?? "other");
  const startedOn = String(form.get("startedOn") ?? "");
  if (!AD_FORMATS.some((f) => f.id === format) || !/^\d{4}-\d{2}-\d{2}$/.test(startedOn)) redirect("/competitors?error=ad");
  let competitorId: string | null = String(form.get("competitorId") ?? "") || null;
  if (competitorId) {
    const [c] = await db.select({ id: schema.competitors.id }).from(schema.competitors).where(and(eq(schema.competitors.id, competitorId), eq(schema.competitors.userId, user.id)));
    competitorId = c?.id ?? null;
  }
  await db.insert(schema.competitorAds).values({
    userId: user.id,
    competitorId,
    url: url(form.get("url")),
    product: str(form.get("product"), 120),
    format,
    hook: str(form.get("hook"), 200),
    notes: str(form.get("notes"), 500),
    startedOn,
  });
  revalidatePath("/competitors");
}

export async function toggleAd(form: FormData) {
  const user = await auth();
  const id = String(form.get("id"));
  const [ad] = await db.select().from(schema.competitorAds).where(and(eq(schema.competitorAds.id, id), eq(schema.competitorAds.userId, user.id)));
  if (!ad) return;
  if (form.get("delete") === "1") await db.delete(schema.competitorAds).where(eq(schema.competitorAds.id, ad.id));
  else await db.update(schema.competitorAds).set({ stillRunning: !ad.stillRunning }).where(eq(schema.competitorAds.id, ad.id));
  revalidatePath("/competitors");
}

export async function makeScript(form: FormData) {
  const user = await auth();
  const [ad] = await db.select().from(schema.competitorAds).where(and(eq(schema.competitorAds.id, String(form.get("adId"))), eq(schema.competitorAds.userId, user.id)));
  if (!ad) return;
  const productId = String(form.get("productId") ?? "");
  const custom = str(form.get("productName"), 120);
  let title = custom ?? "your product";
  let priceCents: number | null = null;
  if (productId) {
    const [p] = await db.select({ title: schema.products.title, price: schema.products.priceCents }).from(schema.products).where(and(eq(schema.products.id, productId), eq(schema.products.userId, user.id)));
    if (p) {
      title = p.title;
      priceCents = p.price;
    }
  }
  const comp = ad.competitorId ? (await db.select({ name: schema.competitors.name }).from(schema.competitors).where(eq(schema.competitors.id, ad.competitorId)))[0] : null;
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(`${ad.startedOn}T12:00:00Z`)) / 86400_000));
  const body = buildScript({ format: ad.format, product: title, priceCents, competitorHook: ad.hook, competitorName: comp?.name ?? null, daysRunning: days });
  const [s] = await db.insert(schema.adScripts).values({ userId: user.id, adId: ad.id, productTitle: title, body, format: ad.format }).returning({ id: schema.adScripts.id });
  redirect(`/competitors?script=${s.id}#script`);
}

export async function deleteScript(form: FormData) {
  const user = await auth();
  await db.delete(schema.adScripts).where(and(eq(schema.adScripts.id, String(form.get("id"))), eq(schema.adScripts.userId, user.id)));
  revalidatePath("/competitors");
}
