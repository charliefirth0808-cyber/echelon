"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { RANGE_KEYS, RANGE_LABELS, type Granularity, type RangeKey } from "@/lib/dates";

const PLATFORM_NAMES: Record<string, string> = {
  shopify: "Shopify",
  ebay: "eBay",
  woocommerce: "WooCommerce",
  etsy: "Etsy",
  amazon: "Amazon",
  tiktok_shop: "TikTok Shop",
};

export function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-[34px] rounded-full border px-3 text-[13px] font-medium transition-colors ${
        active ? "border-brand-bright/40 bg-brand/16 text-brand-soft" : "border-white/9 text-muted hover:bg-white/5 hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}

export function DashboardFilters({
  range,
  from,
  to,
  store,
  granularity,
  hourly,
  stores,
}: {
  range: RangeKey;
  from: string;
  to: string;
  store: string;
  granularity: Granularity;
  hourly: boolean;
  stores: { id: string; name: string; platform: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [customOpen, setCustomOpen] = useState(range === "custom");
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);

  const push = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    start(() => router.push(`${pathname}?${next.toString()}`, { scroll: false }));
  };

  const platforms = [...new Set(stores.map((s) => s.platform))];

  return (
    <div className={`flex flex-col gap-3 transition-opacity ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        {RANGE_KEYS.filter((k) => k !== "custom").map((k) => (
          <Pill
            key={k}
            active={range === k}
            onClick={() => {
              setCustomOpen(false);
              push({ range: k, from: null, to: null, gran: null });
            }}
          >
            {RANGE_LABELS[k]}
          </Pill>
        ))}
        <Pill active={range === "custom" || customOpen} onClick={() => setCustomOpen((o) => !o)}>
          Custom
        </Pill>
        <label htmlFor="store-filter" className="sr-only">
          Stores
        </label>
        <select
          id="store-filter"
          value={store}
          onChange={(e) => push({ store: e.target.value === "all" ? null : e.target.value })}
          className="ml-auto min-h-[34px] rounded-full border border-white/9 bg-ink px-3 text-[13px] text-fg"
        >
          <option value="all">All stores</option>
          {platforms.length > 1 && (
            <optgroup label="Platforms">
              {platforms.map((p) => (
                <option key={p} value={`platform:${p}`}>
                  All {PLATFORM_NAMES[p] ?? p}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Stores">
            {stores.map((s) => (
              <option key={s.id} value={`store:${s.id}`}>
                {s.name}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      {customOpen && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (f && t) push({ range: "custom", from: f, to: t, gran: null });
          }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="from" className="text-xs text-faint">
              From
            </label>
            <input id="from" type="date" value={f} max={t || undefined} onChange={(e) => setF(e.target.value)} className="input min-h-[38px] w-auto" required />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="to" className="text-xs text-faint">
              To
            </label>
            <input id="to" type="date" value={t} min={f || undefined} onChange={(e) => setT(e.target.value)} className="input min-h-[38px] w-auto" required />
          </div>
          <button type="submit" className="btn btn-primary min-h-[38px]">
            Apply
          </button>
        </form>
      )}

      {!hourly && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-faint">Group by</span>
          {(["day", "week", "month"] as const).map((g) => (
            <Pill key={g} active={granularity === g} onClick={() => push({ gran: g })}>
              {g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}
            </Pill>
          ))}
        </div>
      )}
    </div>
  );
}
