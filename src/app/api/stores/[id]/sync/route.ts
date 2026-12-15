import { and, eq } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { SYNCABLE, syncStore } from "@/integrations/sync-store";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { isSameOrigin } from "@/lib/same-origin";

export const maxDuration = 300;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  const [store] = await db
    .select({ id: schema.stores.id, platform: schema.stores.platform, status: schema.stores.status })
    .from(schema.stores)
    .where(and(eq(schema.stores.id, id), eq(schema.stores.userId, user.id)));
  if (store && (SYNCABLE as readonly string[]).includes(store.platform) && rateLimit(`sync:${id}`, 6, 60 * 60 * 1000).ok) {
    after(() => syncStore(id));
  }
  return NextResponse.redirect(new URL("/stores?sync=started", req.url), 303);
}
