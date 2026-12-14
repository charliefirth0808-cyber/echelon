import { and, eq, inArray } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { normalizeShop, verifyWebhookHmac } from "@/integrations/shopify/auth";
import { syncOneOrder, syncOneProduct } from "@/integrations/shopify/sync";
import { logActivity } from "@/lib/activity";

export const maxDuration = 60;

// One endpoint for every Shopify webhook, including the mandatory privacy (compliance) topics.
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookHmac(raw, req.headers.get("x-shopify-hmac-sha256"))) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const topic = req.headers.get("x-shopify-topic") ?? "";
  const shop = normalizeShop(req.headers.get("x-shopify-shop-domain"));
  if (!shop) return new NextResponse("ok");
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse("ok");
  }

  const stores = await db
    .select({ id: schema.stores.id, userId: schema.stores.userId, name: schema.stores.name })
    .from(schema.stores)
    .where(and(eq(schema.stores.platform, "shopify"), eq(schema.stores.externalId, shop)));
  const ids = stores.map((s) => s.id);

  switch (topic) {
    case "app/uninstalled": {
      if (ids.length) {
        await db
          .update(schema.stores)
          .set({ status: "disconnected", accessTokenEnc: null, refreshTokenEnc: null, tokenExpiresAt: null, lastError: "Echelon was uninstalled from this store in Shopify" })
          .where(inArray(schema.stores.id, ids));
        for (const s of stores) await logActivity(s.userId, "store.uninstalled", `${s.name} was disconnected in Shopify`, { storeId: s.id, level: "warn" });
      }
      break;
    }
    case "orders/create":
    case "orders/updated": {
      const gid = body.admin_graphql_api_id as string | undefined;
      if (gid) after(async () => { for (const id of ids) await syncOneOrder(id, gid).catch(() => {}); });
      break;
    }
    case "products/create":
    case "products/update": {
      const gid = body.admin_graphql_api_id as string | undefined;
      if (gid) after(async () => { for (const id of ids) await syncOneProduct(id, gid).catch(() => {}); });
      break;
    }
    case "products/delete": {
      const id = body.id as number | undefined;
      if (id && ids.length) {
        await db
          .delete(schema.products)
          .where(and(inArray(schema.products.storeId, ids), eq(schema.products.externalId, `gid://shopify/Product/${id}`)));
      }
      break;
    }
    // ---- Privacy compliance topics ----
    case "customers/redact": {
      const cid = (body.customer as { id?: number } | undefined)?.id;
      if (cid && ids.length) {
        await db
          .delete(schema.customers)
          .where(and(inArray(schema.customers.storeId, ids), eq(schema.customers.externalId, `gid://shopify/Customer/${cid}`)));
      }
      break;
    }
    case "shop/redact": {
      // 48 hours after uninstall: delete everything we hold for this shop.
      if (ids.length) await db.delete(schema.stores).where(inArray(schema.stores.id, ids));
      break;
    }
    case "customers/data_request": {
      // Echelon stores only a customer's name, email and order history, all visible to the
      // merchant in their own dashboard. Record the request so it can be answered.
      for (const s of stores) {
        await logActivity(s.userId, "privacy.data_request", `Shopify sent a customer data request for ${s.name}`, { storeId: s.id, level: "warn" });
      }
      break;
    }
  }
  return new NextResponse("ok");
}
