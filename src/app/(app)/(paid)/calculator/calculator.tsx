"use client";

import { useState } from "react";
import { calcProfit, type CalcInput } from "@/lib/profit-calc";

type Product = { id: string; title: string; priceCents: number; costCents: number | null };
type Fields = Record<keyof CalcInput, string>;

const usd = (v: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v);
const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);

const INPUTS: { key: keyof CalcInput; label: string; hint?: string }[] = [
  { key: "price", label: "Selling price ($)" },
  { key: "cost", label: "Product cost ($)", hint: "What one unit costs you from the supplier." },
  { key: "shipping", label: "Shipping you pay ($)" },
  { key: "feePct", label: "Fees (%)", hint: "Payment and platform fees. Shopify Payments is about 2.9." },
  { key: "feeFixed", label: "Fixed fee per order ($)" },
  { key: "adCost", label: "Ad cost per sale ($)", hint: "Ad spend ÷ orders. Leave at 0 to see what you can afford." },
  { key: "targetMarginPct", label: "Margin you want after ads (%)" },
];

export function Calculator({ products, start }: { products: Product[]; start: Partial<Fields> }) {
  const [f, setF] = useState<Fields>({ price: "", cost: "", shipping: "", feePct: "2.9", feeFixed: "0.30", adCost: "", targetMarginPct: "20", ...start });
  const num = (k: keyof CalcInput) => Number(f[k].replace(/[$,%\s]/g, ""));
  const r = calcProfit({ price: num("price"), cost: num("cost"), shipping: num("shipping"), feePct: num("feePct"), feeFixed: num("feeFixed"), adCost: num("adCost"), targetMarginPct: num("targetMarginPct") });
  const ready = num("price") > 0;

  const results = [
    { k: "Profit per sale before ads", v: ready ? usd(r.beforeAds) : "—", note: ready ? `${pct(r.marginBeforeAds)} margin · ${usd(r.fees)} in fees` : undefined, bad: ready && r.beforeAds < 0 },
    { k: "Most an ad can cost per sale", v: ready && r.beforeAds > 0 ? usd(r.beforeAds) : "—", note: "Spend more than this per order and the sale loses money." },
    { k: "Break-even ROAS", v: r.breakEvenRoas == null ? "—" : `${r.breakEvenRoas.toFixed(2)}×`, note: "Sales ÷ ad spend has to stay above this." },
    { k: "Profit per sale after ads", v: ready ? usd(r.afterAds) : "—", note: ready ? `${pct(r.marginAfterAds)} margin` : undefined, bad: ready && r.afterAds < 0 },
    { k: `Price for a ${f.targetMarginPct || 0}% margin`, v: r.targetPrice == null ? "—" : usd(r.targetPrice), note: r.targetPrice == null ? "No price can leave that much after these fees." : "After product, shipping, fees and ads." },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="glass flex flex-col gap-3 p-5 text-sm">
        <h2 className="font-display text-lg font-semibold">Your numbers</h2>
        {products.length > 0 && (
          <label className="flex flex-col gap-1 text-xs text-muted">
            Start from one of your products
            <select
              className="input min-h-10"
              defaultValue=""
              onChange={(e) => {
                const p = products.find((x) => x.id === e.target.value);
                if (p) setF((cur) => ({ ...cur, price: (p.priceCents / 100).toFixed(2), cost: p.costCents == null ? cur.cost : (p.costCents / 100).toFixed(2) }));
              }}
            >
              <option value="">Type them in myself</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                  {p.costCents == null ? " (no cost yet)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          {INPUTS.map(({ key, label, hint }) => (
            <label key={key} className={`flex flex-col gap-1 text-xs text-muted ${hint ? "col-span-2" : ""}`}>
              {label}
              <input inputMode="decimal" value={f[key]} onChange={(e) => setF((cur) => ({ ...cur, [key]: e.target.value }))} placeholder="0.00" className="input min-h-10" />
              {hint && <span className="text-faint">{hint}</span>}
            </label>
          ))}
        </div>
      </section>

      <section className="glass flex flex-col gap-3 p-5 text-sm" aria-live="polite">
        <h2 className="font-display text-lg font-semibold">What it comes to</h2>
        {results.map((x) => (
          <div key={x.k} className="rounded-xl border border-line bg-white/[0.02] p-3">
            <p className="text-xs text-muted">{x.k}</p>
            <p className={`mt-1 font-display text-2xl font-semibold tabular-nums ${x.bad ? "text-danger" : ""}`}>{x.v}</p>
            {x.note && <p className="text-xs text-faint">{x.note}</p>}
          </div>
        ))}
      </section>
    </div>
  );
}
