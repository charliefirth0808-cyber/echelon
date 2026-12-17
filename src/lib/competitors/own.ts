import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { scanOwnStore } from "./store";
import type { StoreProfile } from "./types";

/** Re-reads the member's real Shopify storefronts when their profile is older than a day (or `force`). */
export async function refreshOwnProfiles(userId: string, force = false) {
  const stores = await db
    .select()
    .from(schema.stores)
    .where(and(eq(schema.stores.userId, userId), eq(schema.stores.platform, "shopify"), eq(schema.stores.isDemo, false)));
  if (!stores.length) return;
  const have = await db.select().from(schema.storeProfiles).where(eq(schema.storeProfiles.userId, userId));
  const fresh = new Map(have.map((h) => [h.storeId, h.scannedAt.getTime()]));
  const due = stores.filter((s) => force || Date.now() - (fresh.get(s.id) ?? 0) > 86_400_000).slice(0, 3);
  await Promise.all(due.map(scanOwnStore));
}

/** The member's storefront facts: the first real Shopify store that could be read, or null. */
export async function ownProfile(userId: string): Promise<{ profile: StoreProfile | null; error: string | null; hasShopify: boolean }> {
  const rows = await db
    .select({ profile: schema.storeProfiles.profile, error: schema.storeProfiles.scanError })
    .from(schema.storeProfiles)
    .where(eq(schema.storeProfiles.userId, userId));
  const ok = rows.find((r) => r.profile && !r.profile.passwordProtected);
  return { profile: ok?.profile ?? null, error: ok ? null : (rows.find((r) => r.error)?.error ?? (rows.find((r) => r.profile?.passwordProtected) ? "Your store is password-protected, so its storefront can't be checked." : null)), hasShopify: rows.length > 0 };
}
