import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { parseYMD } from "@/lib/dates";
import { EXPENSE_CATEGORIES } from "@/lib/finance";
import { isSameOrigin } from "@/lib/same-origin";

const ymd = z.string().refine((s) => parseYMD(s) !== null, "date");
const Input = z.object({
  category: z.enum(EXPENSE_CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  amount: z
    .string()
    .transform((s) => Number(s.replace(/[$,\s]/g, "")))
    .refine((n) => Number.isFinite(n) && n > 0 && n <= 10_000_000, "amount"),
  spentOn: ymd,
  store: z.string().optional(),
  vendor: z.string().trim().max(80).optional(),
  note: z.string().trim().max(200).optional(),
  repeat: z.enum(["none", "monthly"]).default("none"),
  endsOn: z.union([ymd, z.literal("")]).optional(),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  await requirePaidAccess();
  const form = Object.fromEntries((await req.formData()).entries()) as Record<string, string>;
  const back = form.back?.startsWith("/finances") ? form.back : "/finances";
  const sep = back.includes("?") ? "&" : "?";
  const parsed = Input.safeParse({ ...form, repeat: form.repeat === "monthly" ? "monthly" : "none" });
  if (!parsed.success) return NextResponse.redirect(new URL(`${back}${sep}expense=invalid`, req.url), 303);
  const v = parsed.data;
  let storeId: string | null = null;
  if (v.store && v.store !== "shared") {
    const [s] = await db
      .select({ id: schema.stores.id })
      .from(schema.stores)
      .where(and(eq(schema.stores.id, v.store), eq(schema.stores.userId, user.id)));
    if (!s) return NextResponse.redirect(new URL(`${back}${sep}expense=invalid`, req.url), 303);
    storeId = s.id;
  }
  await db.insert(schema.expenses).values({
    userId: user.id,
    storeId,
    category: v.category as (typeof schema.expenses.$inferInsert)["category"],
    vendor: v.vendor || null,
    note: v.note || null,
    amountCents: Math.round(v.amount * 100),
    spentOn: v.spentOn,
    repeat: v.repeat,
    endsOn: v.repeat === "monthly" && v.endsOn ? v.endsOn : null,
  });
  return NextResponse.redirect(new URL(`${back}${sep}expense=added`, req.url), 303);
}
