import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { adEntriesFor, loadAds, todayFor } from "@/lib/ads/store";
import { AD_VERDICT_META, platformLabel } from "@/lib/ads/verdict";
import { money } from "@/lib/lists";
import { deleteAd, deleteEntry, logNumbers, saveAd, setStopped } from "../actions";
import { AdFields, AdMessage, DayFields } from "../ad-forms";

export const metadata = { title: "Ad Tracker" };

const times = (n: number | null) => (n == null ? "—" : `${n.toFixed(2)}×`);

export default async function AdPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { ads, products } = await loadAds(user.id, user.timezone);
  const ad = ads.find((a) => a.id === id);
  if (!ad) notFound();
  const entries = await adEntriesFor(user.id, ad.id);
  const j = ad.judgement;
  const meta = AD_VERDICT_META[j.verdict];
  const here = `/keep-or-kill/${ad.id}`;
  const today = todayFor(user.timezone);
  const costPerOrder = ad.orders > 0 ? Math.round(ad.spend / ad.orders) : null;
  const pct = ad.margin == null ? null : `${Math.round(ad.margin * 100)}%`;
  const marginNote =
    ad.marginSource === "typed"
      ? `Break-even uses the ${pct} margin you typed.`
      : ad.marginSource === "sales"
        ? `Break-even uses ${ad.productTitle}'s ${pct} margin from its last 30 days of sales, after product cost, fees and refunds.`
        : ad.marginSource === "price"
          ? `Break-even uses ${ad.productTitle}'s ${pct} margin: its price minus its cost. Fees and shipping aren't in that, so type your own margin below if they matter.`
          : ad.productId
            ? `${ad.productTitle ?? "This product"} has no cost yet. Add its cost on the Products page, or type a margin below.`
            : "Pick the product this ad sells, or type a margin below, to get a verdict.";

  const facts = [
    { k: "Spend", v: money(ad.spend) },
    { k: "Sales", v: money(ad.revenue), note: `${ad.orders.toLocaleString("en-US")} order${ad.orders === 1 ? "" : "s"}` },
    { k: "ROAS", v: times(j.roas), note: j.breakEvenRoas == null ? undefined : `break-even ${times(j.breakEvenRoas)}` },
    { k: "Cost per order", v: costPerOrder == null ? "—" : money(costPerOrder), note: j.maxCostPerOrder == null ? undefined : `a sale earns ${money(j.maxCostPerOrder)} before ads` },
    { k: "After ad spend", v: j.profit == null ? "—" : money(j.profit), bad: j.profit != null && j.profit < 0 },
  ];

  return (
    <>
      <Link href="/keep-or-kill" className="text-sm text-muted hover:underline">
        ← All ads
      </Link>
      <PageHeader title={ad.name} subtitle={`${platformLabel(ad.platform)}${ad.productTitle ? ` · ${ad.productTitle}` : ""}${ad.stopped ? " · turned off" : ""}`} />
      <AdMessage msg={sp.msg} />

      <section className="glass flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`badge border px-4 py-1.5 font-display text-xl ${meta.tone}`}>{meta.label}</span>
          <span className="text-sm text-muted">{meta.action}</span>
        </div>
        <ul className="flex flex-col gap-1 text-sm">
          {j.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {facts.map((f) => (
            <div key={f.k} className="rounded-xl border border-line bg-white/[0.02] p-3">
              <p className="text-xs text-muted">{f.k}</p>
              <p className={`mt-1 font-display text-xl font-semibold tabular-nums ${f.bad ? "text-danger" : ""}`}>{f.v}</p>
              {f.note && <p className="text-xs text-faint">{f.note}</p>}
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">{marginNote}</p>
        {!ad.synced && (
          <form action={setStopped}>
            <input type="hidden" name="id" value={ad.id} />
            <input type="hidden" name="back" value={here} />
            <input type="hidden" name="stop" value={ad.stopped ? "false" : "true"} />
            <button className="btn min-h-10">{ad.stopped ? "It's running again" : "I turned this ad off"}</button>
          </form>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {ad.synced ? (
          <section className="glass flex flex-col gap-3 p-5 text-sm">
            <h2 className="font-display text-lg font-semibold">Numbers come in by themselves</h2>
            <p className="text-muted">
              This ad belongs to a connected {platformLabel(ad.platform)} ad account. Its spend, orders and sales update once a day and whenever you press Sync now on the Ad Tracker. Whether it&apos;s running follows the platform too.
            </p>
            <p className="text-muted">Pick the product it sells, or type a margin, so it can be judged.</p>
          </section>
        ) : (
          <section className="glass flex flex-col gap-3 p-5 text-sm">
            <h2 className="font-display text-lg font-semibold">Log a day&apos;s numbers</h2>
            <p className="text-xs text-muted">Entering the same day again replaces it.</p>
            <form action={logNumbers} className="grid grid-cols-2 gap-3">
              <input type="hidden" name="adId" value={ad.id} />
              <input type="hidden" name="back" value={here} />
              <DayFields today={today} />
              <button className="btn btn-primary col-span-2">Save numbers</button>
            </form>
          </section>
        )}

        <section className="glass flex flex-col gap-3 p-5 text-sm">
          <h2 className="font-display text-lg font-semibold">Edit this ad</h2>
          <form action={saveAd} className="grid grid-cols-2 gap-3">
            <input type="hidden" name="id" value={ad.id} />
            <input type="hidden" name="back" value={here} />
            <AdFields products={products} ad={ad} />
            <button className="btn col-span-2">Save changes</button>
          </form>
        </section>
      </div>

      <section className="glass relative overflow-x-auto">
        <h2 className="px-4 pt-4 font-display text-base font-semibold">Day by day</h2>
        {entries.length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-sm text-muted">{ad.synced ? "No numbers yet." : "No numbers yet. Add the first day above."}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col" className="num">Spend</th>
                <th scope="col" className="num">Orders</th>
                <th scope="col" className="num">Sales</th>
                <th scope="col" className="num">ROAS</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap text-muted">{e.day}</td>
                  <td className="num">{money(e.spendCents)}</td>
                  <td className="num">{e.orders.toLocaleString("en-US")}</td>
                  <td className="num">{money(e.revenueCents)}</td>
                  <td className="num">{times(e.spendCents > 0 ? e.revenueCents / e.spendCents : null)}</td>
                  <td className="text-right">
                    {!ad.synced && (
                    <form action={deleteEntry}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="back" value={here} />
                      <button className="text-xs text-danger hover:underline" aria-label={`Remove the numbers for ${e.day}`}>
                        Remove
                      </button>
                    </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <form action={deleteAd} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={ad.id} />
        <button className="btn btn-danger min-h-10">Delete this ad and its numbers</button>
        <span className="text-xs text-muted">
          {ad.synced
            ? "Its spend also leaves Finances. While its ad account is connected, the next update brings it back with its recent numbers."
            : "Its spend also leaves Finances. To keep the history, use \"I turned this ad off\" instead."}
        </span>
      </form>
    </>
  );
}
