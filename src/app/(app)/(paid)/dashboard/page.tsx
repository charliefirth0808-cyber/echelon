import Link from "next/link";
import { FlaskConical, Link2, Sparkles, Store } from "lucide-react";
import { PageHeader } from "@/components/page";
import { dashboardData, formatMoney, parseStoreFilter, pctChange } from "@/lib/analytics";
import { requireUser } from "@/lib/auth/session";
import { defaultGranularity, formatYMD, RANGE_KEYS, resolveRange, type Granularity, type RangeKey } from "@/lib/dates";
import { platformById } from "@/integrations/registry";
import { DemoButton } from "./demo-button";
import { DashboardFilters } from "./filters";
import { RevenueChart } from "./revenue-chart";

export const metadata = { title: "Dashboard" };

type Search = { range?: string; from?: string; to?: string; store?: string; gran?: string };

function timeAgo(d: Date) {
  const s = Math.max(1, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

function Delta({ cur, prev, goodWhenUp = true }: { cur: number; prev: number; goodWhenUp?: boolean }) {
  const p = pctChange(cur, prev);
  if (p === null) return <span className="text-faint">No previous data</span>;
  const good = goodWhenUp ? p >= 0 : p <= 0;
  return (
    <span className={`font-semibold ${good ? "text-brand-bright" : "text-danger"}`}>
      {p >= 0 ? "↑" : "↓"} {Math.abs(p).toFixed(1)}%
    </span>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rangeKey: RangeKey = (RANGE_KEYS as readonly string[]).includes(sp.range ?? "") ? (sp.range as RangeKey) : "30d";
  const range = resolveRange(rangeKey, user.timezone, new Date(), { from: sp.from, to: sp.to });
  const auto = defaultGranularity(range.days);
  const granularity: Granularity =
    auto === "hour" ? "hour" : sp.gran === "day" || sp.gran === "week" || sp.gran === "month" ? sp.gran : auto;
  const filter = parseStoreFilter(sp.store);

  const d = await dashboardData({ userId: user.id, tz: user.timezone, range, filter, granularity });
  const first = (user.name || "").split(" ")[0];
  const { cur, prev } = d;

  if (!d.hasStores) {
    return (
      <>
        <PageHeader title={first ? `Welcome, ${first}` : "Dashboard"} subtitle="Every store, one view." />
        <section className="glass flex flex-col gap-6 p-7">
          <div className="flex flex-wrap items-center gap-5">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-brand/12 text-brand-soft">
              <Store size={22} aria-hidden="true" />
            </span>
            <div className="min-w-[240px] flex-1">
              <h2 className="font-display text-lg font-semibold">Connect your first store</h2>
              <p className="text-sm text-muted">Your revenue, orders and profit appear here once a store is connected. Shopify and eBay come first.</p>
            </div>
            <Link href="/stores#platforms" className="btn btn-primary">
              <Link2 size={16} aria-hidden="true" /> Connect a store
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5">
            <FlaskConical size={18} className="text-warn" aria-hidden="true" />
            <p className="min-w-[240px] flex-1 text-sm text-muted">
              Want to look around first? Load three sample stores. They&apos;re clearly marked as demo and you can remove them anytime.
            </p>
            <DemoButton op="load" className="btn">
              Explore with demo data
            </DemoButton>
          </div>
        </section>
      </>
    );
  }

  const profitNote =
    cur.costCoverage < 0.999
      ? `${Math.round(cur.costCoverage * 100)}% of items sold have a cost`
      : "before ad spend & expenses";

  const kpis = [
    { label: "Total revenue", value: formatMoney(cur.revenue), delta: <Delta cur={cur.revenue} prev={prev.revenue} />, note: "excl. tax" },
    { label: "Total orders", value: cur.orders.toLocaleString("en-US"), delta: <Delta cur={cur.orders} prev={prev.orders} /> },
    { label: "Estimated profit", value: formatMoney(cur.profit), delta: <Delta cur={cur.profit} prev={prev.profit} />, note: profitNote },
    { label: "Average order value", value: formatMoney(cur.aov, true), delta: <Delta cur={cur.aov} prev={prev.aov} /> },
    { label: "Customers", value: cur.customers.toLocaleString("en-US"), delta: <Delta cur={cur.customers} prev={prev.customers} />, note: "who ordered" },
    { label: "Products", value: d.products.toLocaleString("en-US"), note: "listings" },
    { label: "Conversion rate", value: "—", note: "Arrives with Shopify store analytics" },
    { label: "Refunds", value: formatMoney(cur.refunds), delta: <Delta cur={cur.refunds} prev={prev.refunds} goodWhenUp={false} /> },
  ];

  const maxRev = Math.max(1, ...d.comparison.map((s) => s.revenue));
  const topProfitId = d.comparison.length > 1 && d.comparison.some((s) => s.profit > 0)
    ? [...d.comparison].sort((a, b) => b.profit - a.profit)[0].id
    : null;

  return (
    <>
      {d.hasDemo && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warn/25 bg-warn/8 px-4 py-3" role="note">
          <FlaskConical size={16} className="text-warn" aria-hidden="true" />
          <p className="flex-1 text-sm text-warn">
            <b>Demo data.</b> Stores named &quot;Demo&quot; hold generated sample numbers, not real sales.
          </p>
          <DemoButton op="remove" className="btn min-h-[34px] text-[13px]">
            Remove demo data
          </DemoButton>
        </div>
      )}

      <PageHeader title={first ? `Welcome, ${first}` : "Dashboard"} subtitle={`${range.label} · compared with the previous period`} />

      <DashboardFilters
        range={rangeKey === "custom" && range.key !== "custom" ? "30d" : rangeKey}
        from={sp.from ?? formatYMD(range.startLocal)}
        to={sp.to ?? ""}
        store={sp.store ?? "all"}
        granularity={granularity}
        hourly={granularity === "hour"}
        stores={d.stores.map((s) => ({ id: s.id, name: s.name, platform: s.platform }))}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="glass glass-hover flex min-w-0 flex-col gap-2 p-3.5 sm:gap-2.5 sm:p-[18px]">
            <span className="text-[12px] text-muted sm:text-[13px]">{k.label}</span>
            <span className="truncate font-display text-[21px] font-semibold sm:text-[26px]">{k.value}</span>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {k.delta}
              {k.note && <span className="text-faint">{k.note}</span>}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3.5">
        <div className="min-w-0 flex-[2_1_560px]">
          <RevenueChart points={d.points} />
        </div>

        <section className="glass flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-5">
          <h2 className="text-[15px] font-semibold">Store performance</h2>
          {d.comparison.map((s) => {
            const p = platformById(s.platform)!;
            const margin = s.revenue ? Math.round((s.profit / s.revenue) * 100) : 0;
            return (
              <div key={s.id} className="flex flex-col gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-white/6 text-[13px] font-bold" style={{ color: p.tint }}>
                    {p.letter}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{s.name}</span>
                    <span className="text-xs text-faint">
                      {p.name} · {s.orders.toLocaleString("en-US")} orders
                    </span>
                  </div>
                  {s.id === topProfitId && (
                    <span className="rounded-full bg-brand/14 px-2 py-0.5 text-[11px] font-semibold text-brand-soft">Top profit</span>
                  )}
                </div>
                <div className="h-1.5 rounded-full bg-white/6">
                  <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(s.revenue / maxRev) * 100}%` }} />
                </div>
                <div className="flex justify-between text-xs text-muted">
                  <span>
                    Revenue <b className="text-fg">{formatMoney(s.revenue)}</b>
                  </span>
                  <span>
                    Profit <b className="text-fg">{formatMoney(s.profit)}</b> · {margin}%
                  </span>
                </div>
              </div>
            );
          })}
          {d.insights.length > 0 && (
            <div className="mt-auto flex flex-col gap-2 rounded-xl border border-brand/20 bg-brand/8 p-3">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-brand-soft">
                <Sparkles size={13} aria-hidden="true" /> Insights
              </span>
              <ul className="flex flex-col gap-1.5 text-[13px] text-[#C9CED6]">
                {d.insights.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <div className="flex flex-wrap gap-3.5">
        <section className="glass flex min-w-0 flex-[1_1_420px] flex-col gap-3 p-5">
          <h2 className="text-[15px] font-semibold">Best-selling products</h2>
          {d.best.length === 0 ? (
            <p className="text-sm text-faint">No sales in this period.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {d.best.map((b, i) => (
                <li key={b.title + i} className="flex items-center gap-3">
                  <span className="w-4 text-xs text-faint">{i + 1}</span>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white/6 text-xs font-semibold text-[#C9CED6]">
                    {b.title.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{b.title}</span>
                    <span className="text-xs text-faint">
                      {b.units.toLocaleString("en-US")} sold · {b.storeName}
                    </span>
                  </div>
                  <span className="text-sm font-semibold">{formatMoney(b.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="glass flex min-w-0 flex-[1_1_420px] flex-col gap-3 p-5">
          <h2 className="text-[15px] font-semibold">Recent activity</h2>
          <ul className="flex flex-col gap-3">
            {d.activity.map((a) => (
              <li key={a.id} className="flex items-center gap-3">
                <span
                  className={`size-2 shrink-0 rounded-full ${a.tone === "error" ? "bg-danger" : a.tone === "warn" ? "bg-warn" : "bg-brand-bright"}`}
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{a.text}</span>
                  <span className="text-xs text-faint">{a.sub}</span>
                </div>
                <time className="text-xs text-faint" dateTime={a.at.toISOString()}>
                  {timeAgo(a.at)}
                </time>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
