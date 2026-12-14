import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getAccessToken } from "@/integrations/shopify/auth";
import { logActivity } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/same-origin";

// Disconnects a store and deletes everything Echelon synced from it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  const [store] = await db
    .select({ id: schema.stores.id, platform: schema.stores.platform, name: schema.stores.name, isDemo: schema.stores.isDemo })
    .from(schema.stores)
    .where(and(eq(schema.stores.id, id), eq(schema.stores.userId, user.id)));
  if (!store) return NextResponse.redirect(new URL("/stores", req.url), 303);
  if (store.platform === "shopify" && !store.isDemo) {
    // Uninstall Echelon from the shop so the access is revoked on Shopify's side too.
    try {
      const { shop, token } = await getAccessToken(store.id);
      await fetch(`https://${shop}/admin/api_permissions/current.json`, {
        method: "DELETE",
        headers: { "X-Shopify-Access-Token": token },
        cache: "no-store",
      });
    } catch {
      // Token already gone or expired: deleting our copy below still cuts access.
    }
  }
  await db.delete(schema.stores).where(eq(schema.stores.id, store.id));
  await logActivity(user.id, "store.disconnected", `Disconnected ${store.name} and deleted its synced data`);
  return NextResponse.redirect(new URL("/stores?disconnected=1", req.url), 303);
}
