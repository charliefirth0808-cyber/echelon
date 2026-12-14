import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export type Lesson = typeof schema.lessons.$inferSelect;

export async function listLessons(includeUnpublished = false) {
  const rows = await db
    .select()
    .from(schema.lessons)
    .where(includeUnpublished ? undefined : eq(schema.lessons.published, true))
    .orderBy(asc(schema.lessons.position), asc(schema.lessons.createdAt));
  return rows;
}

// Groups lessons by module, keeping the order of each module's first lesson.
export function byModule(lessons: Lesson[]) {
  const map = new Map<string, Lesson[]>();
  for (const l of lessons) {
    if (!map.has(l.module)) map.set(l.module, []);
    map.get(l.module)!.push(l);
  }
  return [...map.entries()].map(([module, items]) => ({ module, items }));
}

export async function completedIds(userId: string) {
  const rows = await db
    .select({ id: schema.lessonProgress.lessonId })
    .from(schema.lessonProgress)
    .where(eq(schema.lessonProgress.userId, userId));
  return new Set(rows.map((r) => r.id));
}

export async function isCompleted(userId: string, lessonId: string) {
  const row = await db.query.lessonProgress.findFirst({
    where: and(eq(schema.lessonProgress.userId, userId), eq(schema.lessonProgress.lessonId, lessonId)),
  });
  return Boolean(row);
}

// Only http(s) video and image links are accepted.
export function safeMediaUrl(v: string | null | undefined) {
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
