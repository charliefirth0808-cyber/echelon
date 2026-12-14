"use server";

import { asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import type { FormState } from "@/lib/auth/validation";
import { isAdminEmail } from "@/lib/env";

async function requireAdmin() {
  const user = await requireUser();
  if (!isAdminEmail(user.email)) redirect("/course");
  return user;
}

const url = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "Use a link starting with https://")
  .transform((v) => v || null);

const lessonSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  module: z.string().trim().min(1, "Enter a module name.").max(120),
  title: z.string().trim().min(1, "Enter a title.").max(160),
  description: z.string().trim().max(4000).transform((v) => v || null),
  videoUrl: url,
  posterUrl: url,
  durationMin: z
    .string()
    .trim()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v > 0 && v < 1000), "Minutes must be a whole number."),
  isFreePreview: z.string().optional().transform((v) => v === "on"),
  published: z.string().optional().transform((v) => v === "on"),
});

export async function saveLesson(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const raw = Object.fromEntries(form);
  const parsed = lessonSchema.safeParse({
    ...raw,
    description: raw.description ?? "",
    videoUrl: raw.videoUrl ?? "",
    posterUrl: raw.posterUrl ?? "",
    durationMin: raw.durationMin ?? "",
  });
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { fieldErrors: fe, values: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)])) };
  }
  const { id, ...data } = parsed.data;
  if (id) {
    await db.update(schema.lessons).set(data).where(eq(schema.lessons.id, id));
  } else {
    const last = await db.select({ p: schema.lessons.position }).from(schema.lessons).orderBy(asc(schema.lessons.position));
    const position = last.length ? Math.max(...last.map((r) => r.p)) + 1 : 0;
    await db.insert(schema.lessons).values({ ...data, position });
  }
  revalidatePath("/course", "layout");
  revalidatePath("/admin/lessons");
  redirect("/admin/lessons?saved=1");
}

export async function deleteLesson(form: FormData) {
  await requireAdmin();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (id.success) await db.delete(schema.lessons).where(eq(schema.lessons.id, id.data));
  revalidatePath("/course", "layout");
  revalidatePath("/admin/lessons");
}

export async function moveLesson(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const dir = form.get("dir") === "up" ? -1 : 1;
  const all = await db.select({ id: schema.lessons.id }).from(schema.lessons).orderBy(asc(schema.lessons.position), asc(schema.lessons.createdAt));
  const i = all.findIndex((l) => l.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  await db.transaction(async (tx) => {
    for (let k = 0; k < all.length; k++) await tx.update(schema.lessons).set({ position: k }).where(eq(schema.lessons.id, all[k].id));
  });
  revalidatePath("/course", "layout");
  revalidatePath("/admin/lessons");
}
