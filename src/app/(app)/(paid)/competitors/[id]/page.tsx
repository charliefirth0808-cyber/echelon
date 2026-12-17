import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { ArrowLeft, ExternalLink, RefreshCw, ShieldAlert, Sparkles, TrendingUp } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page";
import { db, schema } from "@/db";
import { userStores } from "@/lib/analytics";
import { requireUser } from "@/lib/auth/session";
import { analyze, type Finding } from "@/lib/competitors/analyze";
import { ownProfile } from "@/lib/competitors/own";
import { storefrontHost } from "@/lib/competitors/store";
import { productStats } from "@/lib/insights/stats";
import { deleteCompetitor, rescanCompetitor } from "../actions";
import { ScanButton } from "./scan-button";

export const metadata = { title: "Competitor analysis" };
export const maxDuration = 60;

const $ = (c: number) => `$${(c / 100).toFixed(2)}`;
const LEVEL: Record<Finding["level"], { label: string; tone: string; dot: string }> = {
  high: { label: "Big", tone: "bg-danger/14 text-danger", dot: "bg-danger" },
  medium: { label: "Medium", tone: "bg-warn/12 text-warn", dot: "bg-warn" },
  low: { label: "Small", tone: "bg-white/8 text-muted", dot: "bg-white/40" },
};
const CHANGE: Record<string, string> = { new: "New product", removed: "Removed", price_up: "Price up", price_down: "Price down" };

function ago(d: Date) {
  const m = Math.round((Date.now() - d.getTime()) / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  return h < 36 ? `${h} hour${h > 1 ? "s" : ""} ago` : `${Math.round(h / 24)} days ago`;
}

export default async function CompetitorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [c] = await db.select().from(schema.competitors).where(and(eq(schema.competitors.id, id), eq(schema.competitors.userId, user.id)));
  if (!c) notFound();

  const stores = await userStores(user.id);
  const real = stores.filter((s) => !s.isDemo);
  const scope = (real.length ? real : stores).map((s) => s.id);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [theirs, changes, stats, own, aovRow] = await Promise.all([
    db.select().from(schema.competitorProducts).where(and(eq(schema.competitorProducts.competitorId, c.id), isNull(schema.competitorProducts.removedAt))),
    db.select().from(schema.competitorChanges).where(eq(schema.competitorChanges.competitorId, c.id)).orderBy(desc(schema.competitorChanges.at)).limit(25),
    scope.length ? productStats(user.id, scope) : Promise.resolve([]),
    ownProfile(user.id),
    scope.length
      ? db
          .select({ aov: sql<number>`avg(${schema.orders.totalCents})` })
          .from(schema.orders)
          .where(and(eq(schema.orders.userId, user.id), inArray(schema.orders.storeId, scope), gte(schema.orders.placedAt, since)))
      : Promise.resolve([{ aov: null }]),
  ]);
  const aov = aovRow[0]?.aov ? Math.round(Number(aovRow[0].aov)) : null;
  const a = analyze({
    name: c.name,
    mine: stats.map((s) => ({ id: s.id, title: s.title, priceCents: s.priceCents, imageUrl: s.imageUrl, units30: s.units30 })),
    theirs,
    them: c.profile ?? null,
    you: own.profile,
    aovCents: aov,
    changes,
  });
  const host = storefrontHost(c);
  const analyzed = Boolean(c.isShopify && c.lastScannedAt && theirs.length);
  const todo = a.threats.filter((t) => t.action);

  return (
    <>
      <Link href="/competitors" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft size={15} aria-hidden="true" /> Competitor Watch
      </Link>
      <PageHeader
        title={c.name}
        subtitle={c.lastScannedAt ? `${host ?? ""} · checked ${ago(c.lastScannedAt)} · rechecked daily` : host ? host : "No store link yet"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {host && (
              <a href={`https://${host}`} target="_blank" rel="noopener noreferrer" className="btn min-h-10">
                <ExternalLink size={15} aria-hidden="true" /> Visit store
              </a>
            )}
            {host && (
              <form action={rescanCompetitor}>
                <input type="hidden" name="id" value={c.id} />
                <ScanButton label="Check again" icon={<RefreshCw size={15} aria-hidden="true" />} />
              </form>
            )}
          </div>
        }
      />

      {!real.length && stores.length > 0 && <p className="glass px-5 py-3 text-sm text-muted">Comparing against your sample store. Connect your real store for a true comparison.</p>}
      {sp.error === "wait" && <p className="glass px-5 py-3 text-sm text-warn">Checked a moment ago. Try again in a couple of minutes.</p>}

      {(!host || c.scanError) && (
        <section className="glass flex min-w-0 flex-col gap-3 p-5">
          <h2 className="font-display text-lg font-semibold">{c.scanError ? "This store couldn't be analyzed" : "Add their store link"}</h2>
          {c.scanError && <p className="text-sm text-warn">{c.scanError}</p>}
          <p className="text-sm text-muted">Paste their store&apos;s homepage, e.g. their-store.com. Analysis works on Shopify stores, which most dropshipping stores are.</p>
          <form action={rescanCompetitor} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={c.id} />
            <input name="url" required placeholder="their-store.com" defaultValue={host ?? ""} className="input min-h-10 min-w-[220px] flex-1" />
            <ScanButton label="Analyze store" />
          </form>
        </section>
      )}

      {analyzed && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="glass flex flex-col gap-1 p-4">
              <span className="text-xs text-muted">Threats found</span>
              <span className={`font-display text-3xl font-semibold ${a.threats.some((t) => t.level === "high") ? "text-danger" : ""}`}>{a.threats.length}</span>
            </div>
            <div className="glass flex flex-col gap-1 p-4">
              <span className="text-xs text-muted">Where you&apos;re ahead</span>
              <span className="font-display text-3xl font-semibold text-brand-soft">{a.edges.length}</span>
            </div>
            <div className="glass flex flex-col gap-1 p-4">
              <span className="text-xs text-muted">Products you both sell</span>
              <span className="font-display text-3xl font-semibold">{a.matches.length}</span>
            </div>
            <div className="glass flex flex-col gap-1 p-4">
              <span className="text-xs text-muted">Their new products, 30 days</span>
              <span className="font-display text-3xl font-semibold">{a.launchCount}</span>
            </div>
          </div>

          {!own.profile && (
            <p className="glass px-5 py-3 text-sm text-muted">
              {own.error ?? (own.hasShopify ? "Your storefront hasn't been checked yet." : "Connect your Shopify store to compare shipping, reviews and apps too.")} Product and price comparisons still work.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="glass flex min-w-0 flex-col gap-3 p-5">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                <ShieldAlert size={18} className="text-danger" aria-hidden="true" /> What they have against you
              </h2>
              {a.threats.length === 0 ? (
                <p className="text-sm text-muted">Nothing major. You match or beat them on everything we can check.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {a.threats.map((t, i) => (
                    <li key={i} className="flex flex-col gap-1 border-b border-white/6 pb-3 last:border-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold">{t.title}</span>
                        <span className={`badge shrink-0 ${LEVEL[t.level].tone}`}>{LEVEL[t.level].label}</span>
                      </div>
                      <p className="text-sm text-muted">{t.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="glass flex min-w-0 flex-col gap-3 p-5">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                <TrendingUp size={18} className="text-brand-bright" aria-hidden="true" /> Where you&apos;re ahead
              </h2>
              {a.edges.length === 0 ? (
                <p className="text-sm text-muted">No clear edge yet. The to-do list below is how you build one.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {a.edges.map((t, i) => (
                    <li key={i} className="flex flex-col gap-1 border-b border-white/6 pb-3 last:border-0 last:pb-0">
                      <span className="font-semibold">{t.title}</span>
                      <p className="text-sm text-muted">{t.detail}</p>
                      {t.action && <p className="text-sm text-brand-soft">{t.action}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {todo.length > 0 && (
            <section className="glass flex flex-col gap-3 border-brand/30 p-5">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                <Sparkles size={18} className="text-brand-bright" aria-hidden="true" /> Your plan to beat {c.name}
              </h2>
              <ol className="flex flex-col gap-2.5">
                {todo.map((t, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/8 text-xs font-semibold">{i + 1}</span>
                    <span>
                      <span className={`mr-2 inline-block size-2 rounded-full align-middle ${LEVEL[t.level].dot}`} aria-hidden="true" />
                      {t.action}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="glass overflow-x-auto p-0">
            <h2 className="px-5 pt-5 font-display text-lg font-semibold">Side by side</h2>
            <table className="data-table mt-3 min-w-[560px]">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">What</span></th>
                  <th scope="col">{c.name}</th>
                  <th scope="col">You</th>
                </tr>
              </thead>
              <tbody>
                {a.facts.map((f) => (
                  <tr key={f.label}>
                    <td className="text-muted">{f.label}</td>
                    <td className={f.edge === "them" ? "font-semibold text-warn" : ""}>{f.them}</td>
                    <td className={f.edge === "you" ? "font-semibold text-brand-soft" : ""}>{f.you}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {a.matches.length > 0 && (
            <section className="glass overflow-x-auto p-0">
              <h2 className="px-5 pt-5 font-display text-lg font-semibold">Products you both sell</h2>
              <p className="px-5 text-sm text-muted">Matched by product name. Check the links: names can match on different products.</p>
              <table className="data-table mt-3 min-w-[640px]">
                <thead>
                  <tr>
                    <th scope="col">Your product</th>
                    <th scope="col">Their version</th>
                    <th scope="col" className="num">You</th>
                    <th scope="col" className="num">Them</th>
                    <th scope="col" className="num">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {a.matches.slice(0, 20).map((m) => (
                    <tr key={m.mine.id}>
                      <td>{m.mine.title}</td>
                      <td>
                        <a href={`https://${host}/products/${m.theirs.handle}`} target="_blank" rel="noopener noreferrer" className="hover:underline">
                          {m.theirs.title}
                        </a>
                      </td>
                      <td className="num">{$(m.mine.priceCents)}</td>
                      <td className="num">
                        {$(m.theirs.priceCents)}
                        {m.theirs.compareAtCents && <span className="ml-1 text-xs text-faint line-through">{$(m.theirs.compareAtCents)}</span>}
                      </td>
                      <td className={`num font-semibold ${m.gap >= 0.1 ? "text-danger" : m.gap <= -0.15 ? "text-brand-soft" : "text-muted"}`}>
                        {m.gap > 0 ? "+" : ""}
                        {Math.round(m.gap * 100)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="glass flex min-w-0 flex-col gap-3 p-5">
              <h2 className="font-display text-lg font-semibold">Their best sellers</h2>
              {a.bestsellers.length === 0 ? (
                <p className="text-sm text-muted">They hide their best-selling order.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {a.bestsellers.map((p) => (
                    <li key={p.id} className="flex items-center gap-3">
                      <span className="w-5 text-right text-xs text-faint">{p.bestsellerRank}</span>
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`${p.imageUrl}${p.imageUrl.includes("?") ? "&" : "?"}width=96`} alt="" width={40} height={40} loading="lazy" className="size-10 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="size-10 shrink-0 rounded-lg bg-white/6" />
                      )}
                      <a href={`https://${host}/products/${p.handle}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-sm hover:underline">
                        {p.title}
                      </a>
                      <span className="num text-sm">{$(p.priceCents)}</span>
                      {!p.youSell && <span className="badge shrink-0 bg-warn/12 text-warn">Not yours</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="glass flex min-w-0 flex-col gap-3 p-5">
              <h2 className="font-display text-lg font-semibold">What changed</h2>
              {changes.length === 0 ? (
                <p className="text-sm text-muted">We recheck their store every day. New products, removed products and price changes show up here.</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {changes.map((ch) => (
                    <li key={ch.id} className="flex flex-wrap items-baseline gap-x-2 border-b border-white/6 pb-2 last:border-0">
                      <span className={`badge ${ch.kind === "removed" ? "bg-white/8 text-muted" : ch.kind === "new" ? "bg-brand/14 text-brand-soft" : "bg-warn/12 text-warn"}`}>{CHANGE[ch.kind] ?? ch.kind}</span>
                      <span className="min-w-0 flex-1">{ch.title}</span>
                      <span className="text-xs text-faint">
                        {ch.detail} · {ch.at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: user.timezone })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {a.launches.length > 0 && (
                <>
                  <h3 className="mt-2 text-sm font-semibold">Added in the last 30 days</h3>
                  <ul className="flex flex-col gap-1 text-sm text-muted">
                    {a.launches.map((p) => (
                      <li key={p.id} className="flex justify-between gap-3">
                        <a href={`https://${host}/products/${p.handle}`} target="_blank" rel="noopener noreferrer" className="truncate hover:text-fg hover:underline">
                          {p.title}
                        </a>
                        <span className="shrink-0">
                          {$(p.priceCents)} · {p.publishedAt!.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: user.timezone })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
          <p className="text-xs text-faint">
            Read from their public store pages only. Sales, revenue and ad spend aren&apos;t public, so they aren&apos;t shown. Track their ads on the Competitor Watch page.
          </p>
        </>
      )}

      <form action={deleteCompetitor} className="self-start">
        <input type="hidden" name="id" value={c.id} />
        <input type="hidden" name="back" value="1" />
        <button className="text-xs text-faint hover:text-danger">Remove this competitor</button>
      </form>
    </>
  );
}
