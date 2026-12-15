import { BarChart3 } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { platformById } from "@/integrations/registry";
import { formatMoney, parseStoreFilter, pctChange, series, storeIdsFor, userStores } from "@/lib/analytics";
import { analyticsData } from "@/lib/analytics-deep";
import { requireUser } from "@/lib/auth/session";
import { defaultGranularity, formatYMD, RANGE_KEYS, resolveRange, type Granularity, type RangeKey } from "@/lib/dates";
import { DashboardFilters } from "../dashboard/filters";
import { RevenueChart } from "../dashboard/revenue-chart";

export const metadata = { title: "Analytics" };

type Search = { range?: string; from?: string; to?: string; store?: string; gran?: string };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function Delta({ cur, prev, goodWhenUp = true, points = false }: { cur: number; prev: number; goodWhenUp?: boolean; points?: boolean }) {
  if (points) {
    const d = cur - prev;
    if (!prev && !cur) return <span className="text-faint">No previous data</span>;
    const good = goodWhenUp ? d >= 0 : d <= 0;
    return <span className={`font-semibold ${good ? "text-brand-bright" : "text-danger"}`}>{d >= 0 ? "↑" : "↓"} {Math.abs(d).toFixed(1)} pts</span>;
  }
  const p = pctChange(cur, prev);
  if (p === null) return <span className="text-faint">No previous data</span>;
  const good = goodWhenUp ? p >= 0 : p <= 0;
  return <span className={`font-semibold ${good ? "text-brand-bright" : "text-danger"}`}>{p >= 0 ? "↑" : "↓"} {Math.abs(p).toFixed(1)}%</span>;
}

const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rangeKey: RangeKey = (RANGE_KEYS as readonly string[]).includes(sp.range ?? "") ? (sp.range as RangeKey) : "30d";
  const range = resolveRange(rangeKey, user.timezone, new Date(), { from: sp.from, to: sp.to });
  const auto = defaultGranularity(range.days);
  const granularity: Granularity = auto === "hour" ? "hour" : sp.gran === "day" || sp.gran === "week" || sp.gran === "month" ? sp.gran : auto;
  const stores = await userStores(user.id);

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Analytics" />
        <EmptyState icon={BarChart3} title="No data to analyse yet" body="Connect a store and Echelon shows revenue, order and refund trends, store comparisons and insights from your real sales." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }

  const ids = storeIdsFor(stores, parseStoreFilter(sp.store));
  const [d, points] = await Promise.all([analyticsData(user.id, ids, range, user.timezone), series(user.id, ids, range, granularity, user.timezone)]);
  const filters = (
    <DashboardFilters
      range={rangeKey === "custom" && range.key !== "custom" ? "30d" : rangeKey}
      from={sp.from ?? formatYMD(range.startLocal)}
      to={sp.to ?? ""}
      store={sp.store ?? "all"}
      granularity={granularity}
      hourly={granularity === "hour"}
      stores={stores.map((s) => ({ id: s.id, name: s.name, platform: s.platform }))}
    />
  );
  if (!d) {
    return (
      <>
        <PageHeader title="Analytics" subtitle={range.label} />
        {filters}
        <p className="glass px-5 py-4 text-sm text-muted">No stores match this filter.</p>
      </>
    );
  }
  const { cur, prev } = d;
  const refundRate = pct(cur.refunds, cur.revenue);
  const refundRatePrev = pct(prev.refunds, prev.revenue);
  const returningShare = pct(d.mixCur.returning, d.mixCur.total);
  const returningSharePrev = pct(d.mixPrev.returning, d.mixPrev.total);
  const margin = pct(cur.profit, cur.revenue);
  const marginPrev = pct(prev.profit, prev.revenue);
  const upo = cur.orders ? d.uCur / cur.orders : 0;
  const upoPrev = prev.orders ? d.uPrev / prev.orders : 0;

  const kpis = [
    { label: "Revenue", value: formatMoney(cur.revenue), delta: <Delta cur={cur.revenue} prev={prev.revenue} /> },
    { label: "Orders", value: cur.orders.toLocaleString("en-US"), delta: <Delta cur={cur.orders} prev={prev.orders} /> },
    { label: "Average order value", value: formatMoney(cur.aov, true), delta: <Delta cur={cur.aov} prev={prev.aov} /> },
    { label: "Items per order", value: upo.toFixed(2), delta: <Delta cur={upo} prev={upoPrev} /> },
    { label: "Refund rate", value: `${refundRate.toFixed(1)}%`, delta: <Delta cur={refundRate} prev={refundRatePrev} goodWhenUp={false} points />, note: "refunds ÷ revenue" },
    { label: "New customers", value: d.mixCur.newCustomers.toLocaleString("en-US"), delta: <Delta cur={d.mixCur.newCustomers} prev={d.mixPrev.newCustomers} />, note: "first order in this period" },
    { label: "Returning customers", value: `${returningShare.toFixed(0)}%`, delta: <Delta cur={returningShare} prev={returningSharePrev} points />, note: `${d.mixCur.returning} had ordered before` },
    { label: "Gross margin", value: `${margin.toFixed(1)}%`, delta: <Delta cur={margin} prev={marginPrev} points />, note: "before expenses" },
  ];

  const storeRows = stores
    .filter((s) => ids.includes(s.id))
    .map((s) => {
      const c = d.storesCur.find((x) => x.storeId === s.id);
      const p = d.storesPrev.find((x) => x.storeId === s.id);
      return { ...s, revenue: c?.revenue ?? 0, orders: c?.orders ?? 0, refunds: c?.refunds ?? 0, profit: c?.profit ?? 0, prevRevenue: p?.revenue ?? 0 };
    })
    .sort((a, b) => b.revenue - a.revenue);
  const platforms = [...new Set(storeRows.map((s) => s.platform))].map((pl) => ({
    pl,
    revenue: storeRows.filter((s) => s.platform === pl).reduce((a, s) => a + s.revenue, 0),
    orders: storeRows.filter((s) => s.platform === pl).reduce((a, s) => a + s.orders, 0),
  }));
  const maxDay = Math.max(1, ...d.pat.byDay.map((x) => x.revenue));
  const maxHour = Math.max(1, ...d.pat.byHour.map((x) => x.orders));
  const bestDay = d.pat.byDay.reduce((bi, x, i, a) => (x.revenue > a[bi].revenue ? i : bi), 0);
  const bestHour = d.pat.byHour.reduce((bi, x, i, a) => (x.orders > a[bi].orders ? i : bi), 0);
  const top = [...d.movers].sort((a, b) => b.cur - a.cur).slice(0, 10);
  const rising = [...d.movers].filter((m) => m.cur - m.prev > 0).sort((a, b) => b.cur - b.prev - (a.cur - a.prev)).slice(0, 5);
  const falling = [...d.movers].filter((m) => m.cur - m.prev < 0).sort((a, b) => a.cur - a.prev - (b.cur - b.prev)).slice(0, 5);
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? "";
  const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

  const insights: string[] = [];
  if (cur.orders > 0) insights.push(`${DAYS[bestDay]} is your best day, with ${pct(d.pat.byDay[bestDay].revenue, cur.revenue).toFixed(0)}% of revenue in this period.`);
  if (cur.orders > 0) insights.push(`Most orders come in around ${hourLabel(bestHour)} (${user.timezone.replace(/_/g, " ")} time).`);
  if (rising[0]) insights.push(`${rising[0].title} grew the most: ${formatMoney(rising[0].cur - rising[0].prev)} more revenue than the previous period.`);
  if (falling[0]) insights.push(`${falling[0].title} dropped the most: ${formatMoney(falling[0].prev - falling[0].cur)} less revenue than the previous period.`);
  if (d.mixCur.total > 0) insights.push(`${returningShare.toFixed(0)}% of customers this period had bought from you before.`);
  if (storeRows.length > 1 && cur.revenue > 0) {
    const worst = [...storeRows].filter((s) => s.revenue > 0).sort((a, b) => pct(b.refunds, b.revenue) - pct(a.refunds, a.revenue))[0];
    if (worst && pct(worst.refunds, worst.revenue) > refundRate + 1) insights.push(`${worst.name} has the highest refund rate at ${pct(worst.refunds, worst.revenue).toFixed(1)}%, above your ${refundRate.toFixed(1)}% average.`);
  }

  return (
    <>
      <PageHeader title="Analytics" subtitle={`${range.label} · compared with the previous period`} />
      {filters}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="glass flex min-w-0 flex-col gap-2 p-3.5 sm:p-[18px]">
            <span className="text-[12px] text-muted sm:text-[13px]">{k.label}</span>
            <span className="font-display text-xl font-semibold tabular-nums sm:text-2xl">{k.value}</span>
            <span className="text-xs">
              {k.delta}
              {k.note && <span className="text-faint"> · {k.note}</span>}
            </span>
          </div>
        ))}
      </div>

      <RevenueChart points={points} />

      {insights.length > 0 && (
        <section className="glass p-5">
          <h2 className="mb-3 font-display text-lg font-semibold">What stands out</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {insights.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-brand-bright" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="glass relative overflow-x-auto">
        <h2 className="px-4 pt-4 font-display text-base font-semibold">Store comparison</h2>
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Store</th>
              <th scope="col">Share of revenue</th>
              <th scope="col" className="num">Revenue</th>
              <th scope="col" className="num">vs previous</th>
              <th scope="col" className="num">Orders</th>
              <th scope="col" className="num">Avg order</th>
              <th scope="col" className="num">Refund rate</th>
              <th scope="col" className="num">Gross margin</th>
            </tr>
          </thead>
          <tbody>
            {storeRows.map((s) => {
              const plat = platformById(s.platform);
              const share = pct(s.revenue, cur.revenue);
              return (
                <tr key={s.id}>
                  <td className="whitespace-nowrap">
                    <span className="mr-1.5 font-bold" style={{ color: plat?.tint }}>
                      {plat?.letter}
                    </span>
                    {s.name}
                  </td>
                  <td className="min-w-[140px]">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-white/6">
                        <div className="h-2 rounded-full bg-brand" style={{ width: `${share}%` }} />
                      </div>
                      <span className="w-10 text-right text-xs tabular-nums text-muted">{share.toFixed(0)}%</span>
                    </div>
                  </td>
                  <td className="num">{formatMoney(s.revenue)}</td>
                  <td className="num">
                    <Delta cur={s.revenue} prev={s.prevRevenue} />
                  </td>
                  <td className="num">{s.orders.toLocaleString("en-US")}</td>
                  <td className="num">{s.orders ? formatMoney(s.revenue / s.orders, true) : "—"}</td>
                  <td className="num">{s.revenue ? `${pct(s.refunds, s.revenue).toFixed(1)}%` : "—"}</td>
                  <td className="num">{s.revenue ? `${pct(s.profit, s.revenue).toFixed(1)}%` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass p-5">
          <h2 className="mb-3 font-display text-base font-semibold">Revenue by day of week</h2>
          <div className="flex flex-col gap-2">
            {d.pat.byDay.map((x, i) => (
              <div key={DAYS[i]} className="flex items-center gap-3 text-sm">
                <span className="w-24 shrink-0 text-muted">{DAYS[i]}</span>
                <div className="h-2.5 flex-1 rounded-full bg-white/6">
                  <div className={`h-2.5 rounded-full ${i === bestDay ? "bg-brand-bright" : "bg-brand/60"}`} style={{ width: `${(x.revenue / maxDay) * 100}%` }} />
                </div>
                <span className="w-20 text-right tabular-nums">{formatMoney(x.revenue)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="glass p-5">
          <h2 className="mb-1 font-display text-base font-semibold">Orders by hour</h2>
          <p className="mb-3 text-xs text-faint">In your time zone ({user.timezone.replace(/_/g, " ")})</p>
          <div className="grid grid-cols-12 gap-1" role="img" aria-label={`Busiest hour: ${hourLabel(bestHour)}`}>
            {d.pat.byHour.map((x, h) => (
              <div key={h} className="flex flex-col items-center gap-1">
                <div className="h-9 w-full rounded-md bg-brand" style={{ opacity: 0.08 + 0.92 * (x.orders / maxHour) }} title={`${hourLabel(h)}: ${x.orders} orders`} />
                <span className="text-[10px] text-faint">{h % 3 === 0 ? hourLabel(h) : ""}</span>
              </div>
            ))}
          </div>
          {platforms.length > 1 && (
            <>
              <h2 className="mb-3 mt-6 font-display text-base font-semibold">By platform</h2>
              <div className="flex flex-col gap-2">
                {platforms.map((p) => (
                  <div key={p.pl} className="flex items-center gap-3 text-sm">
                    <span className="w-24 shrink-0 text-muted">{platformById(p.pl)?.name ?? p.pl}</span>
                    <div className="h-2.5 flex-1 rounded-full bg-white/6">
                      <div className="h-2.5 rounded-full bg-brand" style={{ width: `${pct(p.revenue, cur.revenue)}%` }} />
                    </div>
                    <span className="w-28 text-right tabular-nums">
                      {formatMoney(p.revenue)} · {pct(p.revenue, cur.revenue).toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="glass relative overflow-x-auto">
          <h2 className="px-4 pt-4 font-display text-base font-semibold">Top products</h2>
          {top.length === 0 ? (
            <p className="px-4 pb-4 pt-2 text-sm text-muted">No sales in this period.</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col" className="num">Units</th>
                  <th scope="col" className="num">Revenue</th>
                  <th scope="col" className="num">vs previous</th>
                </tr>
              </thead>
              <tbody>
                {top.map((p) => (
                  <tr key={p.title + p.storeId}>
                    <td className="min-w-[180px]">
                      <div className="font-medium">{p.title}</div>
                      <div className="text-xs text-faint">{storeName(p.storeId)}</div>
                    </td>
                    <td className="num">{p.units.toLocaleString("en-US")}</td>
                    <td className="num">{formatMoney(p.cur)}</td>
                    <td className="num">
                      <Delta cur={p.cur} prev={p.prev} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="glass flex flex-col gap-4 p-5 text-sm">
          {[
            { title: "Rising", list: rising, up: true },
            { title: "Falling", list: falling, up: false },
          ].map((g) => (
            <div key={g.title}>
              <h2 className="mb-2 font-display text-base font-semibold">{g.title}</h2>
              {g.list.length === 0 ? (
                <p className="text-muted">Nothing {g.up ? "rising" : "falling"} against the previous period.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {g.list.map((p) => (
                    <li key={p.title + p.storeId} className="flex justify-between gap-3">
                      <span className="truncate">{p.title}</span>
                      <span className={`shrink-0 tabular-nums font-semibold ${g.up ? "text-brand-bright" : "text-danger"}`}>
                        {g.up ? "+" : "−"}
                        {formatMoney(Math.abs(p.cur - p.prev))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
