import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { syncEbayStore } from "./ebay/sync";
import { syncShopifyStore } from "./shopify/sync";

/** Syncs any connected store with the adapter for its platform. */
export async function syncStore(storeId: string) {
  const [s] = await db.select({ platform: schema.stores.platform, isDemo: schema.stores.isDemo }).from(schema.stores).where(eq(schema.stores.id, storeId));
  if (!s || s.isDemo) return;
  if (s.platform === "shopify") return syncShopifyStore(storeId);
  if (s.platform === "ebay") return syncEbayStore(storeId);
}

export const SYNCABLE = ["shopify", "ebay"] as const;
