import { PLATFORMS } from "@/integrations/registry";
import { ebayEnabled, shopifyEnabled } from "@/lib/env";

const BADGE = {
  live: { label: "Available", cls: "text-brand-soft bg-brand/14" },
  phase3: { label: "Phase 3", cls: "text-brand-soft bg-brand/14" },
  later: { label: "After Shopify & eBay", cls: "text-muted bg-white/6" },
  needs_approval: { label: "Needs approval", cls: "text-warn bg-warn/10" },
} as const;

export function ShopifyConnectForm({ shop = "", label = "Connect Shopify" }: { shop?: string; label?: string }) {
  return (
    <form action="/api/integrations/shopify/start" method="post" className="flex flex-col gap-2">
      <label className="text-xs text-muted" htmlFor={`shop-${shop || "new"}`}>
        Your store address
      </label>
      <div className="flex gap-2">
        <input
          id={`shop-${shop || "new"}`}
          name="shop"
          required
          defaultValue={shop}
          readOnly={Boolean(shop)}
          placeholder="your-store.myshopify.com"
          autoComplete="off"
          spellCheck={false}
          className="input min-w-0 flex-1"
        />
        <button className="btn btn-primary shrink-0">{label}</button>
      </div>
    </form>
  );
}

export function EbayConnectForm({ label = "Connect eBay" }: { label?: string }) {
  return (
    <form action="/api/integrations/ebay/start" method="post">
      <button className="btn btn-primary w-full">{label}</button>
    </form>
  );
}

export function PlatformCatalog() {
  const shopifyLive = shopifyEnabled();
  const ebayLive = ebayEnabled();
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3.5">
      {PLATFORMS.map((p) => {
        const live = (p.id === "shopify" && shopifyLive) || (p.id === "ebay" && ebayLive);
        const b = BADGE[live ? "live" : p.availability];
        return (
          <div key={p.id} className="glass glass-hover flex flex-col gap-3.5 p-[18px]">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-[11px] bg-white/6 text-[17px] font-bold" style={{ color: p.tint }}>
                {p.letter}
              </span>
              <span className="flex-1 text-[15px] font-semibold">{p.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${b.cls}`}>{b.label}</span>
            </div>
            <p className="text-[13px] leading-relaxed text-muted">{p.blurb}</p>
            {live && p.id === "ebay" ? (
              <EbayConnectForm />
            ) : live ? (
              <ShopifyConnectForm />
            ) : (
              <button className="btn" disabled>
                Connect {p.name} · not available yet
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
