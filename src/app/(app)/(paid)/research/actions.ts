"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { parseCents } from "@/lib/ads/verdict";
import { requireUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { IDEA_STATUSES } from "./statuses";

const BASE = "/research";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function done(msg: string): never {
  redirect(`${BASE}?msg=${msg}`);
}

async function auth() {
  const user = await requireUser();
  await requirePaidAccess();
  return user;
}

/** An http(s) link, or null. Anything else (javascript:, data:) is refused so a saved link is always safe to click. */
function link(v: FormDataEntryValue | null): string | null | undefined {
  const s = String(v ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : undefined;
  } catch {
    return undefined;
  }
}

/** A dollar amount, null when left empty, undefined when it isn't one. */
function amount(v: FormDataEntryValue | null) {
  if (String(v ?? "").trim() === "") return null;
  return parseCents(v, 1_000_000_00) ?? undefined;
}

function fields(form: FormData) {
  const name = String(form.get("name") ?? "").trim().slice(0, 120);
  const status = String(form.get("status") ?? "idea");
  const supplierUrl = link(form.get("supplierUrl"));
  const competitorAdUrl = link(form.get("competitorAdUrl"));
  const costCents = amount(form.get("cost"));
  const priceCents = amount(form.get("price"));
  if (!name || !IDEA_STATUSES.some((s) => s.value === status) || supplierUrl === undefined || competitorAdUrl === undefined || costCents === undefined || priceCents === undefined) return null;
  return { name, status, supplierUrl, competitorAdUrl, costCents, priceCents, notes: String(form.get("notes") ?? "").trim().slice(0, 1000) || null };
}

export async function addIdea(form: FormData) {
  const user = await auth();
  const f = fields(form);
  if (!f) done("invalid");
  await db.insert(schema.productIdeas).values({ userId: user.id, ...f });
  done("added");
}

export async function saveIdea(form: FormData) {
  const user = await auth();
  const id = String(form.get("id") ?? "");
  const f = fields(form);
  if (!UUID.test(id) || !f) done("invalid");
  await db.update(schema.productIdeas).set({ ...f, updatedAt: new Date() }).where(and(eq(schema.productIdeas.id, id), eq(schema.productIdeas.userId, user.id)));
  done("saved");
}

export async function deleteIdea(form: FormData) {
  const user = await auth();
  const id = String(form.get("id") ?? "");
  if (UUID.test(id)) await db.delete(schema.productIdeas).where(and(eq(schema.productIdeas.id, id), eq(schema.productIdeas.userId, user.id)));
  done("deleted");
}
