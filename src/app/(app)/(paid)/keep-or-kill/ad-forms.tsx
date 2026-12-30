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
  synced: "That ad's numbers come from its connected ad account, so they can't be typed in.",
  acct_connected: "Ad account connected. Its ads and their numbers are coming in now: refresh in a minute.",
  acct_pick: "Connected. That sign-in covers more than one ad account, so switch on the ones to track below.",
  acct_synced: "Numbers updated.",
  acct_paused: "That account is switched off. Its ads and numbers stay.",
  acct_removed: "Ad account disconnected. Its ads stay here as typed-in ads.",
  acct_sync_failed: "That account couldn't be read just now. The reason is shown on it below.",
  acct_off: "Connecting that platform isn't switched on yet.",
  acct_declined: "Access wasn't approved, so nothing was connected.",
  acct_bad: "That request didn't come from the ad platform. Start again from this page.",
  acct_expired: "That connection attempt expired. Please try again.",
  acct_failed: "The ad platform didn't hand over access. Please try again.",
  acct_none: "That sign-in has no ad accounts, so nothing was connected.",
  acct_limited: "Too many attempts. Try again in a little while.",
  invalid: "Something in the form didn't add up. Check the name, the amounts and the day, then try again.",
};

const WARN = new Set(["invalid", "synced", "acct_sync_failed", "acct_off", "acct_declined", "acct_bad", "acct_expired", "acct_failed", "acct_none", "acct_limited"]);

export function AdMessage({ msg }: { msg?: string }) {
  const text = msg ? AD_MESSAGES[msg] : undefined;
  if (!text) return null;
  return (
    <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${WARN.has(msg!) ? "border-warn/30 bg-warn/10 text-warn" : "border-brand/30 bg-brand/10 text-brand-soft"}`}>
      {text}
    </p>
  );
}
