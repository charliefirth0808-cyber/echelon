"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { hasEntitlement } from "@/lib/billing/access";

export async function toggleComplete(form: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(form.get("lessonId"));
  if (!id.success) return;
  const lesson = await db.query.lessons.findFirst({ where: eq(schema.lessons.id, id.data) });
  if (!lesson) return;
  if (!lesson.isFreePreview && !(await hasEntitlement(user.id, "course"))) return;
  const where = and(eq(schema.lessonProgress.userId, user.id), eq(schema.lessonProgress.lessonId, id.data));
  const existing = await db.query.lessonProgress.findFirst({ where });
  if (existing) await db.delete(schema.lessonProgress).where(where);
  else await db.insert(schema.lessonProgress).values({ userId: user.id, lessonId: id.data }).onConflictDoNothing();
  revalidatePath("/course", "layout");
}
