import Link from "next/link";
import { Gauge } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters } from "@/components/list/filters";
import { requireUser } from "@/lib/auth/session";
import { productStats, VERDICT_META, type Verdict } from "@/lib/insights/stats";
import { money, storeScope } from "@/lib/lists";

export const metadata = { title: "Products" };

const ORDER: Verdict[] = ["scale", "fix", "watch", "kill", "needs_cost"];
const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);

export default async function ScorecardPage({ searchParams }: { searchParams: Promise<{ store?: string; v?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  if (!stores.length) {
    return (
      <>
        <PageHeader title="Products" tab="/scorecard" />
        <EmptyState icon={Gauge} title="No products to score yet" body="Connect a store and every product gets a Scale, Fix or Kill verdict, with the reasons why." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }
  const all = await productStats(user.id, ids);
  const counts = Object.fromEntries(ORDER.map((v) => [v, all.filter((s) => s.verdict === v).length])) as Record<Verdict, number>;
  const filter = ORDER.includes(sp.v as Verdict) ? (sp.v as Verdict) : null;
  const rows = all
    .filter((s) => !filter || s.verdict === filter)
    .sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || b.score - a.score);
  const link = (v: Verdict | null) => `/scorecard?${new URLSearchParams({ ...(sp.store ? { store: sp.store } : {}), ...(v ? { v } : {}) })}`;

  return (
    <>
      <PageHeader title="Products" tab="/scorecard" subtitle="Every product judged on margin, sales trend, volume and refunds over the last 30 days." />
      <ListFilters action="/scorecard" store={sp.store} stores={stores} hidden={{ v: filter ?? undefined }} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(["scale", "fix", "watch", "kill"] as Verdict[]).map((v) => (
          <Link key={v} href={link(filter === v ? null : v)} className={`glass flex flex-col gap-1 p-4 transition-colors hover:bg-white/5 ${filter === v ? "border-brand-bright/50" : ""}`}>
            <span className={`badge self-start border ${VERDICT_META[v].tone}`}>{VERDICT_META[v].label}</span>
            <span className="font-display text-3xl font-semibold">{counts[v]}</span>
            <span className="text-xs text-muted">{VERDICT_META[v].action}</span>
          </Link>
        ))}
      </div>
      {counts.needs_cost > 0 && (
        <p className="glass px-5 py-3 text-sm">
          {counts.needs_cost} product{counts.needs_cost === 1 ? " has" : "s have"} no cost, so {counts.needs_cost === 1 ? "it can't" : "they can't"} be judged yet.{" "}
          <Link href="/products?cost=missing" className="font-semibold underline">Add costs</Link>
        </p>
      )}

      {rows.length === 0 ? (
        <p className="glass px-5 py-4 text-sm text-muted">No products here.</p>
      ) : (
        <div className="glass overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Verdict</th>
                <th scope="col" className="num">Score</th>
                <th scope="col" className="num">Margin</th>
                <th scope="col" className="num">Sold, 30 days</th>
                <th scope="col" className="num">Trend</th>
                <th scope="col" className="num">Refunds</th>
                <th scope="col" className="num">Profit, 30 days</th>
                <th scope="col">Why</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className="min-w-[200px] font-medium">{s.title}</td>
                  <td>
                    <span className={`badge border ${VERDICT_META[s.verdict].tone}`}>{VERDICT_META[s.verdict].label}</span>
                  </td>
                  <td className="num">
                    <div className="flex items-center justify-end gap-2">
                      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-white/8">
                        <span className="block h-full rounded-full bg-brand-bright" style={{ width: `${s.score}%` }} />
                      </span>
                      {s.score}
                    </div>
                  </td>
                  <td className={`num ${s.margin != null && s.margin < 0 ? "text-danger" : ""}`}>{pct(s.margin)}</td>
                  <td className="num">{s.units30.toLocaleString("en-US")}</td>
                  <td className={`num ${s.trend != null && s.trend < 0 ? "text-danger" : s.trend != null && s.trend > 0 ? "text-brand-soft" : ""}`}>
                    {s.trend == null ? (s.units30 > 0 ? "New" : "—") : `${s.trend > 0 ? "▲" : s.trend < 0 ? "▼" : ""} ${pct(Math.abs(s.trend))}`}
                  </td>
                  <td className="num">{pct(s.refundRate)}</td>
                  <td className={`num ${s.profit30 < 0 ? "text-danger" : ""}`}>{s.costCents == null ? "—" : money(s.profit30)}</td>
                  <td className="min-w-[260px] text-sm text-muted">{s.reasons.join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">
        Score out of 100: margin 40, sales trend 20, sales volume 20, low refunds 20. Profit is after product cost, fees and refunds, before ad spend and other expenses.
      </p>
    </>
  );
}
