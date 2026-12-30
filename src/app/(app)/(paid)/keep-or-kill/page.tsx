import Link from "next/link";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { AD_PERIODS, adAccountsFor, adPeriod, loadAds, todayFor, type AdRow } from "@/lib/ads/store";
import { AD_VERDICT_META, KEEP_BUFFER, KEEP_MIN_ORDERS, KILL_SPEND_MULTIPLE, platformLabel, type AdVerdict } from "@/lib/ads/verdict";
import { money } from "@/lib/lists";
import { addAd, logNumbers } from "./actions";
import { AdAccounts } from "./ad-accounts";
import { AdFields, AdMessage, DayFields } from "./ad-forms";

export const metadata = { title: "Ad Tracker" };

const ORDER: AdVerdict[] = ["kill", "watch", "keep", "needs_margin"];
const times = (n: number | null) => (n == null ? "—" : `${n.toFixed(2)}×`);

function AdTable({ rows, base }: { rows: AdRow[]; base: string }) {
  return (
    <div className="glass overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Ad</th>
            <th scope="col">Verdict</th>
            <th scope="col" className="num">Spend</th>
            <th scope="col" className="num">Orders</th>
            <th scope="col" className="num">Sales</th>
            <th scope="col" className="num">ROAS</th>
            <th scope="col" className="num">Break-even</th>
            <th scope="col" className="num">After ad spend</th>
            <th scope="col">Why</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const j = a.judgement;
            return (
              <tr key={a.id}>
                <td className="min-w-[200px]">
                  <Link href={`${base}/${a.id}`} className="font-medium hover:underline">
                    {a.name}
                  </Link>
                  <div className="text-xs text-faint">
                    {a.synced && <span className="mr-1.5 rounded bg-brand/12 px-1.5 py-0.5 font-semibold text-brand-soft">Auto</span>}
                    {platformLabel(a.platform)}
                    {a.productTitle ? ` · ${a.productTitle}` : ""}
                  </div>
                </td>
                <td>
                  <span className={`badge border ${AD_VERDICT_META[j.verdict].tone}`}>{AD_VERDICT_META[j.verdict].label}</span>
                </td>
                <td className="num">{money(a.spend)}</td>
                <td className="num">{a.orders.toLocaleString("en-US")}</td>
                <td className="num">{money(a.revenue)}</td>
                <td className="num">{times(j.roas)}</td>
                <td className="num text-muted">{times(j.breakEvenRoas)}</td>
                <td className={`num ${j.profit != null && j.profit < 0 ? "text-danger" : ""}`}>{j.profit == null ? "—" : money(j.profit)}</td>
                <td className="min-w-[260px] text-sm text-muted">{j.reasons.join(" · ")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdTrackerPage({ searchParams }: { searchParams: Promise<{ period?: string; msg?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const period = adPeriod(sp.period);
  const [{ ads, products }, accounts] = await Promise.all([loadAds(user.id, user.timezone, period), adAccountsFor(user.id)]);
  const today = todayFor(user.timezone);
  const base = "/keep-or-kill";
  const here = period === "all" ? base : `${base}?period=${period}`;

  const running = ads.filter((a) => !a.stopped).sort((a, b) => ORDER.indexOf(a.judgement.verdict) - ORDER.indexOf(b.judgement.verdict) || b.spend - a.spend);
  const stopped = ads.filter((a) => a.stopped);
  const typed = running.filter((a) => !a.synced);
  const count = (v: AdVerdict) => running.filter((a) => a.judgement.verdict === v).length;
  const spend = running.reduce((n, a) => n + a.spend, 0);
  const revenue = running.reduce((n, a) => n + a.revenue, 0);
  const judged = running.filter((a) => a.judgement.profit != null);
  const profit = judged.reduce((n, a) => n + (a.judgement.profit ?? 0), 0);

  return (
    <>
      <PageHeader title="Ad Tracker" subtitle="Connect your ad accounts or type the numbers in. Echelon holds each ad against your break-even and says keep, watch or kill." />
      <AdMessage msg={sp.msg} />
      <AdAccounts accounts={accounts} back={here} />

      {ads.length > 0 && (
        <>
          <form action={base} method="get" className="glass flex flex-wrap items-end gap-3 p-3.5" role="search">
            <label className="flex min-w-[160px] flex-[0_1_220px] flex-col gap-1 text-xs text-muted">
              Judge on
              <select name="period" defaultValue={period} className="input min-h-10">
                {AD_PERIODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-primary min-h-10">Apply</button>
          </form>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(["keep", "watch", "kill"] as AdVerdict[]).map((v) => (
              <div key={v} className="glass flex flex-col gap-1 p-4">
                <span className={`badge self-start border ${AD_VERDICT_META[v].tone}`}>{AD_VERDICT_META[v].label}</span>
                <span className="font-display text-3xl font-semibold">{count(v)}</span>
                <span className="text-xs text-muted">{AD_VERDICT_META[v].action}</span>
              </div>
            ))}
            <div className="glass flex flex-col gap-1 p-4">
              <span className="text-xs text-muted">After ad spend</span>
              <span className={`font-display text-3xl font-semibold tabular-nums ${profit < 0 ? "text-danger" : ""}`}>{judged.length ? money(profit) : "—"}</span>
              <span className="text-xs text-muted">
                {money(spend)} spent · {money(revenue)} in sales{spend > 0 ? ` · ROAS ${times(revenue / spend)}` : ""}
              </span>
            </div>
          </div>
          {count("needs_margin") > 0 && (
            <p className="glass px-5 py-3 text-sm">
              {count("needs_margin")} ad{count("needs_margin") === 1 ? " has" : "s have"} no margin, so {count("needs_margin") === 1 ? "it can't" : "they can't"} be judged yet. Open the ad and pick its product or type a margin.
            </p>
          )}

          {running.length > 0 ? <AdTable rows={running} base={base} /> : <p className="glass px-5 py-4 text-sm text-muted">No ads running. Add one below.</p>}
        </>
      )}

      <div className={`grid gap-4 ${typed.length ? "lg:grid-cols-2" : ""}`}>
        <section className="glass flex flex-col gap-3 p-5 text-sm">
          <h2 className="font-display text-lg font-semibold">Add an ad by hand</h2>
          <p className="text-xs text-muted">
            For an ad on a platform you haven&apos;t connected. {ads.length === 0 ? "Copy its spend, orders and sales from the platform's ads manager. " : ""}
            The numbers are optional here. You can add them day by day later.
          </p>
          <form action={addAd} className="grid grid-cols-2 gap-3">
            <input type="hidden" name="back" value={here} />
            <AdFields products={products} />
            <DayFields today={today} />
            <button className="btn btn-primary col-span-2">Add ad</button>
          </form>
        </section>

        {typed.length > 0 && (
          <section className="glass flex flex-col gap-3 p-5 text-sm">
            <h2 className="font-display text-lg font-semibold">Log a day&apos;s numbers</h2>
            <p className="text-xs text-muted">For ads you added by hand. One line per ad per day. Entering the same day again replaces it, so you can fix a typo.</p>
            <form action={logNumbers} className="grid grid-cols-2 gap-3">
              <input type="hidden" name="back" value={here} />
              <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
                Ad
                <select name="adId" required className="input min-h-10">
                  {typed.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <DayFields today={today} />
              <button className="btn btn-primary col-span-2">Save numbers</button>
            </form>
          </section>
        )}
      </div>

      {stopped.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-display text-base font-semibold text-muted">Turned off</h2>
          <AdTable rows={stopped} base={base} />
        </section>
      )}

      <p className="text-xs text-muted">
        Break-even ROAS is 1 ÷ your margin: at a 40% margin an ad has to bring in $2.50 for every $1 spent. Keep means ROAS is at least {Math.round((KEEP_BUFFER - 1) * 100)}% above break-even on {KEEP_MIN_ORDERS} or more orders. Kill means it&apos;s below break-even
        after spending {KILL_SPEND_MULTIPLE} times what one sale earns. Everything else is Watch. Spend logged here counts as ad spend in{" "}
        <Link href="/finances" className="underline">
          Finances
        </Link>{" "}
        and your net profit, so don&apos;t add it there too.
      </p>
    </>
  );
}
