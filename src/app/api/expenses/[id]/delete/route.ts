import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/same-origin";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  const { id } = await params;
  const back = String((await req.formData()).get("back") ?? "/finances");
  const safe = back.startsWith("/finances") ? back : "/finances";
  if (/^[0-9a-f-]{36}$/.test(id)) {
    await db.delete(schema.expenses).where(and(eq(schema.expenses.id, id), eq(schema.expenses.userId, user.id)));
  }
  return NextResponse.redirect(new URL(`${safe}${safe.includes("?") ? "&" : "?"}expense=deleted`, req.url), 303);
}
