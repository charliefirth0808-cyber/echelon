import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { SYNCABLE, syncStore } from "@/integrations/sync-store";
import { env } from "@/lib/env";

export const maxDuration = 300;

// Daily safety net behind webhooks: catches anything missed and keeps refresh tokens fresh.
export async function GET(req: Request) {
  const secret = env().CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const stores = await db
    .select({ id: schema.stores.id })
    .from(schema.stores)
    .where(and(inArray(schema.stores.platform, [...SYNCABLE]), eq(schema.stores.isDemo, false), inArray(schema.stores.status, ["connected", "error", "syncing"])));
  const started = Date.now();
  let done = 0;
  for (const s of stores) {
    if (Date.now() - started > 240_000) break;
    await syncStore(s.id);
    done++;
  }
  return NextResponse.json({ stores: stores.length, synced: done });
}
