import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { requirePaidAccess } from "@/lib/billing/access";
import { listRange, storeScope } from "@/lib/lists";
import { listOrders, ORDER_STATUS_OPTIONS } from "@/lib/orders-query";

const csv = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  await requirePaidAccess();
  const sp = new URL(req.url).searchParams;
  const { stores, ids } = await storeScope(user.id, sp.get("store") ?? undefined);
  const { range } = listRange(sp.get("range") ?? undefined, user.timezone, "30d");
  const status = ORDER_STATUS_OPTIONS.some((o) => o.value === sp.get("status")) ? sp.get("status")! : "all";
  const customer = sp.get("customer");
  const res = await listOrders(
    {
      userId: user.id,
      storeIds: ids,
      from: range?.start ?? null,
      to: range?.end ?? null,
      status,
      q: (sp.get("q") ?? "").trim().slice(0, 100),
      customerId: customer && /^[0-9a-f-]{36}$/.test(customer) ? customer : undefined,
    },
    1,
    10_000,
  );
  const name = (id: string) => stores.find((s) => s.id === id)?.name ?? "";
  const lines = [
    ["Date", "Order", "Store", "Customer", "Items", "Currency", "Total", "Refunded", "Payment", "Fulfillment", "Est. profit"].map(csv).join(","),
    ...res.rows.map((o) =>
      [o.placedAt.toISOString(), o.number, name(o.storeId), o.customer, o.items, o.currency, (o.total / 100).toFixed(2), (o.refunded / 100).toFixed(2), o.payment, o.fulfillment, (o.profit / 100).toFixed(2)]
        .map(csv)
        .join(","),
    ),
  ];
  return new NextResponse(lines.join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="echelon-orders.csv"`, "Cache-Control": "no-store" },
  });
}
