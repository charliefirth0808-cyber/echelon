import { db, schema } from "@/db";

export async function logActivity(
  userId: string,
  type: string,
  message: string,
  opts: { storeId?: string; level?: "info" | "warn" | "error" } = {},
) {
  await db.insert(schema.activityEvents).values({
    userId,
    type,
    message,
    storeId: opts.storeId,
    level: opts.level ?? "info",
  });
}
