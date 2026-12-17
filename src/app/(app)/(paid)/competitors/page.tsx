import { desc, eq } from "drizzle-orm";
import { ExternalLink, Radar } from "lucide-react";
import { PageHeader } from "@/components/page";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { AD_FORMATS, formatLabel } from "@/lib/insights/ad-templates";
import { formatYMD, localYMD } from "@/lib/dates";
import { addAd, addCompetitor, deleteCompetitor, deleteScript, makeScript, toggleAd } from "./actions";
import { ScanButton } from "./scan-button";
import { ScriptView } from "./script-view";
import Link from "next/link";

export const metadata = { title: "Competitor Watch" };
export const maxDuration = 60;

const daysSince = (ymd: string) => Math.max(0, Math.floor((Date.now() - Date.parse(`${ymd}T12:00:00Z`)) / 86400_000));
function signal(days: number, running: boolean) {
  if (!running) return { label: "Stopped", tone: "bg-white/8 text-muted" };
  if (days >= 30) return { label: "Likely winner", tone: "bg-brand/14 text-brand-soft" };
  if (days >= 14) return { label: "Promising", tone: "bg-warn/12 text-warn" };
  return { label: "Still testing", tone: "bg-white/8 text-muted" };
}

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<{ script?: string; error?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [comps, ads, scripts, products] = await Promise.all([
    db.select().from(schema.competitors).where(eq(schema.competitors.userId, user.id)).orderBy(schema.competitors.name),
    db.select().from(schema.competitorAds).where(eq(schema.competitorAds.userId, user.id)),
    db.select().from(schema.adScripts).where(eq(schema.adScripts.userId, user.id)).orderBy(desc(schema.adScripts.createdAt)).limit(20),
    db.select({ id: schema.products.id, title: schema.products.title }).from(schema.products).where(eq(schema.products.userId, user.id)).orderBy(schema.products.title).limit(300),
  ]);
  const name = (id: string | null) => comps.find((c) => c.id === id)?.name ?? "Unsorted";
  const sorted = ads
    .map((a) => ({ ...a, days: daysSince(a.startedOn) }))
    .sort((a, b) => Number(b.stillRunning) - Number(a.stillRunning) || b.days - a.days);
  const winners = sorted.filter((a) => a.stillRunning && a.days >= 30).length;
  const open = sp.script ? scripts.find((s) => s.id === sp.script) : null;
  const today = formatYMD(localYMD(new Date(), user.timezone));

  return (
    <>
      <PageHeader title="Competitor Watch" subtitle="Paste a competitor's store to see what they have against you and how to beat them. Track their ads and turn the winners into scripts for your products." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass flex flex-col gap-1 p-4"><span className="text-xs text-muted">Competitors</span><span className="font-display text-3xl font-semibold">{comps.length}</span></div>
        <div className="glass flex flex-col gap-1 p-4"><span className="text-xs text-muted">Ads tracked</span><span className="font-display text-3xl font-semibold">{ads.length}</span></div>
        <div className="glass flex flex-col gap-1 p-4"><span className="text-xs text-muted">Likely winners (30+ days)</span><span className="font-display text-3xl font-semibold text-brand-soft">{winners}</span></div>
        <div className="glass flex flex-col gap-1 p-4"><span className="text-xs text-muted">Scripts made</span><span className="font-display text-3xl font-semibold">{scripts.length}</span></div>
      </div>

      {open && (
        <section id="script" className="glass flex flex-col gap-3 border-brand-bright/40 p-5">
          <h2 className="font-display text-lg font-semibold">Your new ad script</h2>
          <ScriptView body={open.body} />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <section className="glass flex flex-col gap-4 p-5">
          <h2 className="font-display text-lg font-semibold">1 · Add a competitor</h2>
          <p className="-mt-2 text-sm text-muted">Paste their store link and Echelon reads their products, prices, best sellers, shipping, reviews and apps, then compares them with yours.</p>
          <form action={addCompetitor} className="flex flex-col gap-2.5">
            <label className="flex flex-col gap-1 text-xs text-muted">
              Name
              <input name="name" required maxLength={80} placeholder="e.g. CumfyRide" className="input min-h-10" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Their store link
              <input name="url" placeholder="their-store.com" className="input min-h-10" />
            </label>
            <div className="self-start"><ScanButton label="Add & analyze" /></div>
          </form>
          {comps.length > 0 && (
            <ul className="flex flex-col gap-1.5 text-sm">
              {comps.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 border-b border-white/6 py-1.5 last:border-0">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <Link href={`/competitors/${c.id}`} className="font-semibold hover:underline">
                      {c.name}
                    </Link>
                    {c.url && (
                      <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-faint hover:text-fg" aria-label={`Open ${c.name}`}>
                        <ExternalLink size={14} />
                      </a>
                    )}
                    <span className="text-xs text-faint">{ads.filter((a) => a.competitorId === c.id).length} ads</span>
                    {c.isShopify && c.lastScannedAt && !c.scanError ? (
                      <Link href={`/competitors/${c.id}`} className="badge bg-brand/14 text-brand-soft">See analysis</Link>
                    ) : c.scanError ? (
                      <Link href={`/competitors/${c.id}`} className="badge bg-warn/12 text-warn">Couldn&apos;t analyze</Link>
                    ) : (
                      <Link href={`/competitors/${c.id}`} className="badge bg-white/8 text-muted">Add store link</Link>
                    )}
                  </span>
                  <form action={deleteCompetitor}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="text-xs text-faint hover:text-danger">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <div className="rounded-xl bg-white/4 p-3 text-xs text-muted">
            <b className="text-fg">Then track their ads:</b> open the Meta Ad Library, search the brand, and look at &quot;Started running on&quot;. Ads still running after 30+ days are usually making money.
          </div>
        </section>

        <section className="glass flex flex-col gap-4 p-5">
          <h2 className="font-display text-lg font-semibold">2 · Save an ad you found</h2>
          {sp.error === "ad" && <p className="text-sm text-danger">Pick a format and the date it started running.</p>}
          <form action={addAd} className="grid gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-muted">
              Competitor
              <select name="competitorId" className="input min-h-10">
                <option value="">Not listed</option>
                {comps.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Started running on
              <input name="startedOn" type="date" required max={today} className="input min-h-10" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Format
              <select name="format" className="input min-h-10" defaultValue="ugc">
                {AD_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Their product
              <input name="product" maxLength={120} placeholder="e.g. Car neck pillow" className="input min-h-10" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted sm:col-span-2">
              Their hook (first line or on-screen text)
              <input name="hook" maxLength={200} placeholder="e.g. POV: you finally sleep on a road trip" className="input min-h-10" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted sm:col-span-2">
              Ad link (optional)
              <input name="url" placeholder="Ad Library link to this ad" className="input min-h-10" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted sm:col-span-2">
              Notes (optional)
              <input name="notes" maxLength={500} placeholder="What makes it work? Angle, offer, music…" className="input min-h-10" />
            </label>
            <button className="btn btn-primary self-start sm:col-span-2">Save ad</button>
          </form>
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">3 · Tracked ads, longest running first</h2>
        {sorted.length === 0 ? (
          <div className="glass flex flex-col items-center gap-2 p-8 text-center">
            <Radar size={28} className="text-brand-bright" aria-hidden="true" />
            <p className="text-sm text-muted">No ads saved yet. Save a competitor&apos;s ad above to start tracking it.</p>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {sorted.map((a) => {
              const sig = signal(a.days, a.stillRunning);
              return (
                <article key={a.id} className={`glass flex flex-col gap-3 p-5 ${a.stillRunning && a.days >= 30 ? "border-brand/40" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-faint">{name(a.competitorId)} · {formatLabel(a.format)}</p>
                      <h3 className="font-semibold">{a.product ?? "Untitled ad"}</h3>
                    </div>
                    <span className={`badge ${sig.tone}`}>{sig.label}</span>
                  </div>
                  <p className="text-sm">
                    <span className="font-display text-2xl font-semibold">{a.days}</span> <span className="text-muted">days {a.stillRunning ? "running" : "ran"} · since {a.startedOn}</span>
                  </p>
                  {a.hook && <p className="rounded-lg bg-white/4 px-3 py-2 text-sm">&ldquo;{a.hook}&rdquo;</p>}
                  {a.notes && <p className="text-sm text-muted">{a.notes}</p>}
                  <form action={makeScript} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="adId" value={a.id} />
                    {products.length > 0 ? (
                      <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs text-muted">
                        Make my version for
                        <select name="productId" className="input min-h-10">
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>{p.title}</option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs text-muted">
                        Make my version for
                        <input name="productName" maxLength={120} required placeholder="Your product's name" className="input min-h-10" />
                      </label>
                    )}
                    <button className="btn btn-primary min-h-10">Make my version</button>
                  </form>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {a.url && (
                      <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-brand-soft underline">Open ad</a>
                    )}
                    <form action={toggleAd}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="text-faint hover:text-fg">{a.stillRunning ? "Mark as stopped" : "Mark as running"}</button>
                    </form>
                    <form action={toggleAd}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="delete" value="1" />
                      <button className="text-faint hover:text-danger">Delete</button>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {scripts.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">Your ad scripts</h2>
          {scripts.map((s) => (
            <details key={s.id} className="glass p-4">
              <summary className="cursor-pointer text-sm font-semibold">
                {formatLabel(s.format)} · {s.productTitle} <span className="font-normal text-faint">· {s.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: user.timezone })}</span>
              </summary>
              <div className="mt-3 flex flex-col gap-3">
                <ScriptView body={s.body} />
                <div className="flex gap-2">
                  <form action={deleteScript}>
                    <input type="hidden" name="id" value={s.id} />
                    <button className="btn min-h-9 text-xs">Delete script</button>
                  </form>
                </div>
              </div>
            </details>
          ))}
        </section>
      )}
    </>
  );
}
