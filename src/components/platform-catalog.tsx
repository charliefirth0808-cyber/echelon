import { PLATFORMS } from "@/integrations/registry";

const BADGE = {
  phase3: { label: "Phase 3", cls: "text-brand-soft bg-brand/14" },
  later: { label: "After Shopify & eBay", cls: "text-muted bg-white/6" },
  needs_approval: { label: "Needs approval", cls: "text-warn bg-warn/10" },
} as const;

export function PlatformCatalog() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3.5">
      {PLATFORMS.map((p) => {
        const b = BADGE[p.availability];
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
            <button className="btn" disabled title="Store connections are built in Phase 3">
              Connect {p.name} · not available yet
            </button>
          </div>
        );
      })}
    </div>
  );
}
