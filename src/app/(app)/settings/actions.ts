"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { requireUser } from "@/lib/auth/session";
import type { FormState } from "@/lib/auth/validation";

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z.string().trim().min(1, "Enter your name.").max(80).safeParse(form.get("name"));
  if (!parsed.success) return { fieldErrors: { name: parsed.error.issues[0].message } };
  await db.update(schema.users).set({ name: parsed.data, updatedAt: new Date() }).where(eq(schema.users.id, user.id));
  revalidatePath("/", "layout");
  return { error: undefined };
}

export async function unlinkDiscord() {
  const user = await requireUser();
  await db
    .update(schema.users)
    .set({ discordId: null, discordUsername: null, updatedAt: new Date() })
    .where(eq(schema.users.id, user.id));
  await logActivity(user.id, "discord.unlinked", "Discord account unlinked");
  revalidatePath("/settings");
}
