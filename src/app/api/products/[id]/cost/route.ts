import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { isSameOrigin } from "@/lib/same-origin";

// Sets a product's unit cost, and fills it in on past order lines that had no cost.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  await requirePaidAccess();
  const { id } = await params;
  const form = await req.formData();
  const back = String(form.get("back") ?? "/products");
  const safeBack = back.startsWith("/products") ? back : "/products";
  const raw = String(form.get("cost") ?? "").trim().replace(/[$,\s]/g, "");
  const value = raw === "" ? null : Number(raw);
  if (value !== null && (!Number.isFinite(value) || value < 0 || value > 1_000_000)) {
    return NextResponse.redirect(new URL(`${safeBack}${safeBack.includes("?") ? "&" : "?"}cost=bad`, req.url), 303);
  }
  const cents = value === null ? null : Math.round(value * 100);
  const [p] = await db
    .update(schema.products)
    .set({ costCents: cents, updatedAt: new Date() })
    .where(and(eq(schema.products.id, id), eq(schema.products.userId, user.id)))
    .returning({ id: schema.products.id });
  if (p && cents !== null && form.get("backfill") === "on") {
    await db
      .update(schema.orderLines)
      .set({ unitCostCents: cents })
      .where(and(eq(schema.orderLines.productId, p.id), eq(schema.orderLines.userId, user.id), isNull(schema.orderLines.unitCostCents)));
  }
  return NextResponse.redirect(new URL(`${safeBack}${safeBack.includes("?") ? "&" : "?"}cost=saved`, req.url), 303);
}
