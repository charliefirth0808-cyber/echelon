import Link from "next/link";
import { ArrowRight, Sun } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page";
import { ListFilters } from "@/components/list/filters";
import { formatMoney } from "@/lib/analytics";
import { requireUser } from "@/lib/auth/session";
import { buildBrief } from "@/lib/insights/brief";
import { storeScope } from "@/lib/lists";
import { getSettings } from "@/lib/notify";
import { setDailyBrief } from "./actions";

export const metadata = { title: "Daily Brief" };

const TONE = {
  urgent: { dot: "bg-danger", label: "Do today" },
  fix: { dot: "bg-warn", label: "Fix" },
  good: { dot: "bg-brand-bright", label: "Opportunity" },
  info: { dot: "bg-sky-400", label: "Heads up" },
} as const;

function Delta({ c }: { c: number | null }) {
  if (c == null) return <span className="text-xs text-faint">no sales last week</span>;
  return <span className={`text-xs font-semibold ${c >= 0 ? "text-brand-soft" : "text-danger"}`}>{c >= 0 ? "▲" : "▼"} {Math.abs(Math.round(c * 100))}% vs last week</span>;
}

export default async function BriefPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { stores, ids } = await storeScope(user.id, sp.store);
  if (!stores.length) {
    return (
      <>
        <PageHeader title="Daily Brief" />
        <EmptyState icon={Sun} title="Your brief starts with your first store" body="Connect a store and every morning you'll get yesterday's numbers and the 3 things worth doing today." action={{ href: "/stores", label: "Connect a store" }} />
      </>
    );
  }
  const [b, settings] = await Promise.all([buildBrief(user.id, ids, user.timezone), getSettings(user.id)]);
  const day = b.date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: user.timezone });

  return (
    <>
      <PageHeader
        title="Daily Brief"
        subtitle={`Yesterday, ${day}, compared with the same day last week.`}
        actions={
          <form action={setDailyBrief}>
            <input type="hidden" name="on" value={settings.dailyBrief ? "false" : "true"} />
            <button className="btn min-h-10">{settings.dailyBrief ? "Stop morning DMs" : "Send me this every morning on Discord"}</button>
          </form>
        }
      />
      <ListFilters action="/brief" store={sp.store} stores={stores} />
      {settings.dailyBrief && !user.discordId && <p className="glass px-5 py-3 text-sm text-warn">Link your Discord account in Settings to get the brief by DM.</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Revenue", value: formatMoney(b.yesterday.revenue), c: b.revenueChange },
          { label: "Profit", value: formatMoney(b.yesterday.profit), c: b.profitChange },
          { label: "Orders", value: b.yesterday.orders.toLocaleString("en-US"), c: b.ordersChange },
        ].map((k) => (
          <div key={k.label} className="glass flex flex-col gap-1 p-5">
            <span className="text-xs text-muted">{k.label}</span>
            <span className="font-display text-3xl font-semibold">{k.value}</span>
            <Delta c={k.c} />
          </div>
        ))}
      </div>

      <section className="glass flex flex-col gap-3 p-5">
        <h2 className="font-display text-lg font-semibold">What to do today</h2>
        {b.actions.length === 0 ? (
          <p className="text-sm text-muted">Nothing needs you today. Your stores look healthy.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {b.actions.map((a, i) => (
              <li key={i}>
                <Link href={a.href} className="flex items-center gap-3 rounded-xl border border-white/8 px-4 py-3 transition-colors hover:bg-white/5">
                  <span className={`h-2.5 w-2.5 flex-none rounded-full ${TONE[a.tone].dot}`} aria-hidden="true" />
                  <span className="flex-1 text-sm">
                    <b className="mr-1.5 text-xs uppercase tracking-wide text-faint">{TONE[a.tone].label}</b>
                    {a.text}
                  </span>
                  <ArrowRight size={16} className="text-faint" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
        )}
        {b.moreActions > 0 && <p className="text-xs text-muted">+{b.moreActions} more on the Scorecard and Restock pages.</p>}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass flex flex-col gap-3 p-5">
          <h2 className="font-display text-lg font-semibold">Yesterday&apos;s top product</h2>
          {b.topProduct ? (
            <p className="text-sm">
              <b>{b.topProduct.title}</b>
              <br />
              <span className="text-muted">
                {b.topProduct.units} sold · {formatMoney(b.topProduct.revenue)}
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted">No sales yesterday.</p>
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            <Link href="/scorecard?v=scale" className="badge bg-brand/14 text-brand-soft">{b.counts.scale} to scale</Link>
            <Link href="/scorecard?v=fix" className="badge bg-warn/12 text-warn">{b.counts.fix} to fix</Link>
            <Link href="/scorecard?v=kill" className="badge bg-danger/12 text-danger">{b.counts.kill} to kill</Link>
            <Link href="/restock" className="badge bg-white/8 text-muted">{b.counts.reorder} to reorder soon</Link>
          </div>
        </section>
        <section className="glass flex flex-col gap-3 p-5">
          <h2 className="font-display text-lg font-semibold">This month&apos;s goals</h2>
          {b.goals.length === 0 ? (
            <p className="text-sm text-muted">
              No goals yet. <Link href="/goals" className="font-semibold underline">Set one</Link> and the brief tracks your pace.
            </p>
          ) : (
            b.goals.map((g) => (
              <div key={g.label} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-sm">
                  <span>{g.label}</span>
                  <span className="text-muted">
                    {g.value} of {g.target}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/8">
                  <div className={`h-full rounded-full ${g.done ? "bg-brand-bright" : g.onPace ? "bg-brand" : "bg-warn"}`} style={{ width: `${g.progress * 100}%` }} />
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}
