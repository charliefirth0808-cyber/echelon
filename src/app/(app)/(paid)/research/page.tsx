import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { money } from "@/lib/lists";
import { addIdea, deleteIdea, saveIdea } from "./actions";
import { IDEA_STATUSES } from "./statuses";

export const metadata = { title: "Product Research" };

type Idea = typeof schema.productIdeas.$inferSelect;

const MESSAGES: Record<string, string> = {
  added: "Idea added.",
  saved: "Idea saved.",
  deleted: "Idea deleted.",
  invalid: "Something in the form didn't add up. Check the name, the amounts and the links, then try again.",
};
const dollars = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));

function IdeaFields({ idea }: { idea?: Idea }) {
  return (
    <>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        Product
        <input name="name" required maxLength={120} defaultValue={idea?.name} placeholder="Heated neck wrap" className="input min-h-10" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Cost delivered ($)
        <input name="cost" inputMode="decimal" defaultValue={dollars(idea?.costCents ?? null)} placeholder="8.50" className="input min-h-10" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Selling price ($)
        <input name="price" inputMode="decimal" defaultValue={dollars(idea?.priceCents ?? null)} placeholder="34.99" className="input min-h-10" />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        Supplier link
        <input name="supplierUrl" inputMode="url" maxLength={500} defaultValue={idea?.supplierUrl ?? ""} placeholder="https://" className="input min-h-10" />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        A competitor&apos;s ad or store for it
        <input name="competitorAdUrl" inputMode="url" maxLength={500} defaultValue={idea?.competitorAdUrl ?? ""} placeholder="https://" className="input min-h-10" />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        Notes
        <textarea name="notes" maxLength={1000} rows={2} defaultValue={idea?.notes ?? ""} placeholder="Why it could sell, who it's for, what to test first" className="input min-h-16 py-2" />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        Where it stands
        <select name="status" defaultValue={idea?.status ?? "idea"} className="input min-h-10">
          {IDEA_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ msg?: string; show?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ideas = await db.select().from(schema.productIdeas).where(eq(schema.productIdeas.userId, user.id)).orderBy(desc(schema.productIdeas.updatedAt)).limit(300);
  const filter = IDEA_STATUSES.find((s) => s.value === sp.show)?.value ?? null;
  const rows = ideas.filter((i) => !filter || i.status === filter);
  const text = sp.msg ? MESSAGES[sp.msg] : undefined;

  return (
    <>
      <PageHeader title="Product Research" subtitle="Every product you're weighing up in one place: what it costs, what it could sell for, who's already advertising it, and where your test stands." />
      {text && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${sp.msg === "invalid" ? "border-warn/30 bg-warn/10 text-warn" : "border-brand/30 bg-brand/10 text-brand-soft"}`}>
          {text}
        </p>
      )}

      {ideas.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {IDEA_STATUSES.map((s) => (
            <Link key={s.value} href={filter === s.value ? "/research" : `/research?show=${s.value}`} className={`glass flex flex-col gap-1 p-4 transition-colors hover:bg-white/5 ${filter === s.value ? "border-brand-bright/50" : ""}`}>
              <span className={`badge self-start border ${s.tone}`}>{s.label}</span>
              <span className="font-display text-3xl font-semibold">{ideas.filter((i) => i.status === s.value).length}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="flex flex-col gap-3">
          {rows.length === 0 && <p className="glass px-5 py-4 text-sm text-muted">{ideas.length ? "No ideas here." : "No ideas yet. Add the first product you're thinking about."}</p>}
          {rows.map((i) => {
            const s = IDEA_STATUSES.find((x) => x.value === i.status) ?? IDEA_STATUSES[0];
            const both = i.costCents != null && i.priceCents != null && i.priceCents > 0;
            const profit = both ? i.priceCents! - i.costCents! : null;
            return (
              <article key={i.id} className="glass flex flex-col gap-3 p-5 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{i.name}</h2>
                  <span className={`badge border ${s.tone}`}>{s.label}</span>
                </div>
                <dl className="grid grid-cols-3 gap-3">
                  {[
                    { k: "Cost delivered", v: money(i.costCents) },
                    { k: "Selling price", v: money(i.priceCents) },
                    { k: "Left before fees and ads", v: profit == null ? "—" : `${money(profit)} (${Math.round((profit / i.priceCents!) * 100)}%)`, bad: profit != null && profit <= 0 },
                  ].map((x) => (
                    <div key={x.k} className="rounded-xl border border-line bg-white/[0.02] p-3">
                      <dt className="text-xs text-muted">{x.k}</dt>
                      <dd className={`mt-1 font-display text-lg font-semibold tabular-nums ${x.bad ? "text-danger" : ""}`}>{x.v}</dd>
                    </div>
                  ))}
                </dl>
                {i.notes && <p className="whitespace-pre-line text-muted">{i.notes}</p>}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
                  {i.supplierUrl && (
                    <a href={i.supplierUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-soft hover:underline">
                      Supplier
                    </a>
                  )}
                  {i.competitorAdUrl && (
                    <a href={i.competitorAdUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-soft hover:underline">
                      Competitor
                    </a>
                  )}
                  {both && (
                    <Link href={`/calculator?price=${dollars(i.priceCents)}&cost=${dollars(i.costCents)}`} className="text-brand-soft hover:underline">
                      Open in Profit Calculator
                    </Link>
                  )}
                </div>
                <details>
                  <summary className="cursor-pointer text-[13px] text-muted hover:underline">Edit</summary>
                  <form action={saveIdea} className="mt-3 grid grid-cols-2 gap-3">
                    <input type="hidden" name="id" value={i.id} />
                    <IdeaFields idea={i} />
                    <button className="btn col-span-2">Save changes</button>
                  </form>
                  <form action={deleteIdea} className="mt-3">
                    <input type="hidden" name="id" value={i.id} />
                    <button className="text-xs text-danger hover:underline">Delete this idea</button>
                  </form>
                </details>
              </article>
            );
          })}
        </section>

        <section className="glass flex flex-col gap-3 p-5 text-sm">
          <h2 className="font-display text-lg font-semibold">Add an idea</h2>
          <form action={addIdea} className="grid grid-cols-2 gap-3">
            <IdeaFields />
            <button className="btn btn-primary col-span-2">Add idea</button>
          </form>
        </section>
      </div>
    </>
  );
}
