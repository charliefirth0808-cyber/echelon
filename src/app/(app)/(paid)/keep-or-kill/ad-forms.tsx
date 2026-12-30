import { AD_PLATFORMS } from "@/lib/ads/verdict";

type Product = { id: string; title: string; costCents: number | null };

/** Name, platform, product and margin inputs, shared by "Add an ad" and "Edit this ad". */
export function AdFields({ products, ad }: { products: Product[]; ad?: { name: string; platform: string; productId: string | null; marginPct: number | null } }) {
  return (
    <>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        Ad name
        <input name="name" required maxLength={80} defaultValue={ad?.name} placeholder="Pillow UGC video 1" className="input min-h-10" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Where it runs
        <select name="platform" defaultValue={ad?.platform ?? "meta"} className="input min-h-10">
          {AD_PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Product it sells
        <select name="productId" defaultValue={ad?.productId ?? ""} className="input min-h-10">
          <option value="">Not in my stores</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
              {p.costCents == null ? " (no cost yet)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        Your margin % (optional)
        <input name="margin" inputMode="decimal" defaultValue={ad?.marginPct ?? ""} placeholder="Leave empty to use the product's margin" className="input min-h-10" />
        <span className="text-faint">What&apos;s left of each sales dollar after product cost, shipping and fees. A $50 sale that leaves $20 is 40.</span>
      </label>
    </>
  );
}

/** One day's spend, orders and sales. */
export function DayFields({ today }: { today: string }) {
  return (
    <>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Day
        <input name="day" type="date" required defaultValue={today} max={today} className="input min-h-10" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Spend ($)
        <input name="spend" inputMode="decimal" placeholder="25.00" className="input min-h-10" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Orders
        <input name="orders" inputMode="numeric" placeholder="0" className="input min-h-10" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Sales ($)
        <input name="sales" inputMode="decimal" placeholder="0.00" className="input min-h-10" />
      </label>
    </>
  );
}

export const AD_MESSAGES: Record<string, string> = {
  added: "Ad added.",
  saved: "Ad saved.",
  logged: "Numbers saved.",
  removed: "That day was removed.",
  stopped: "Marked as turned off.",
  running: "Marked as running again.",
  deleted: "Ad deleted.",
  invalid: "Something in the form didn't add up. Check the name, the amounts and the day, then try again.",
};

export function AdMessage({ msg }: { msg?: string }) {
  const text = msg ? AD_MESSAGES[msg] : undefined;
  if (!text) return null;
  return (
    <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${msg === "invalid" ? "border-warn/30 bg-warn/10 text-warn" : "border-brand/30 bg-brand/10 text-brand-soft"}`}>
      {text}
    </p>
  );
}
