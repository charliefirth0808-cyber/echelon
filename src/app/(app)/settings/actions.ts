"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { requireUser } from "@/lib/auth/session";
import { timezoneSchema, type FormState } from "@/lib/auth/validation";

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z
    .object({ name: z.string().trim().min(1, "Enter your name.").max(80), timezone: timezoneSchema })
    .safeParse({ name: form.get("name"), timezone: form.get("timezone") });
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { fieldErrors: fe };
  }
  await db
    .update(schema.users)
    .set({ name: parsed.data.name, timezone: parsed.data.timezone, updatedAt: new Date() })
    .where(eq(schema.users.id, user.id));
  revalidatePath("/", "layout");
  return { error: undefined, values: { saved: "1" } };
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
