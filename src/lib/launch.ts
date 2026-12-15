import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isAdminEmail } from "@/lib/env";

const KEY = "launched";

// Until an admin presses "Release Echelon", the public site shows the coming-soon page and
// sign-ups, checkout and the app are closed to everyone except admins.
export const isLaunched = cache(async () => {
  await connection(); // always read the live switch, never at build time
  try {
    const row = await db.query.siteSettings.findFirst({ where: eq(schema.siteSettings.key, KEY) });
    return row?.value === "true";
  } catch (e) {
    console.error("launch switch unreadable; showing coming soon", e);
    return false;
  }
});

export async function setLaunched(on: boolean) {
  await db
    .insert(schema.siteSettings)
    .values({ key: KEY, value: String(on) })
    .onConflictDoUpdate({ target: schema.siteSettings.key, set: { value: String(on), updatedAt: sql`now()` } });
}

export async function launchedAt() {
  const row = await db.query.siteSettings.findFirst({ where: eq(schema.siteSettings.key, KEY) });
  return row?.value === "true" ? row.updatedAt : null;
}

/** True when the visitor should see the full site: it's launched, or they're an admin. */
export async function canSeeFullSite() {
  if (await isLaunched()) return true;
  const user = await getCurrentUser();
  return Boolean(user && isAdminEmail(user.email));
}
