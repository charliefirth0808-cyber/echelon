import { desc, inArray, sql } from "drizzle-orm";
import { Gift } from "lucide-react";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page";
import { requireAdmin } from "@/lib/admin";
import { planById } from "@/lib/billing/plans";
import { revokeGrant } from "./actions";
import { GrantForm } from "./grant-form";

export const metadata = { title: "Members & giveaways" };

const date = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ granted?: string; show?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const now = new Date();
  const grants = await db.select().from(schema.accessGrants).orderBy(desc(schema.accessGrants.createdAt)).limit(300);
  const emails = [...new Set(grants.map((g) => g.email))];
  const users = emails.length
    ? await db.select({ email: schema.users.email, discordUsername: schema.users.discordUsername }).from(schema.users).where(inArray(schema.users.email, emails))
    : [];
  const userByEmail = new Map(users.map((u) => [u.email, u]));
  const [{ members, paying }] = (
    await db.execute(sql`select
      (select count(*) from ${schema.users}) as members,
      (select count(*) from ${schema.subscriptions} where status in ('active','trialing','past_due')) as paying`)
  ).rows as { members: string; paying: string }[];

  const isActive = (g: (typeof grants)[number]) => !g.revokedAt && (!g.endsAt || g.endsAt > now);
  const active = grants.filter(isActive);
  const past = grants.filter((g) => !isActive(g));
  const list = sp.show === "past" ? past : active;

  return (
    <>
      <PageHeader title="Members & giveaways" subtitle="Give free access by email. It works even before the person signs up." />

      <div className="grid grid-cols-3 gap-3">
        {[
          ["Members", members],
          ["Paying", paying],
          ["Free access now", String(active.length)],
        ].map(([l, v]) => (
          <div key={l} className="glass flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{l}</span>
            <span className="font-display text-2xl font-semibold">{Number(v).toLocaleString("en-US")}</span>
          </div>
        ))}
      </div>

      {sp.granted && (
        <p role="status" className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm text-brand-soft">
          Free access given to {sp.granted}. If they don&apos;t have an account yet, it starts when they sign up with that email.
        </p>
      )}

      <section className="glass flex flex-col gap-4 p-6">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <Gift size={17} className="text-brand-bright" aria-hidden="true" /> Give free access
        </h2>
        <GrantForm />
      </section>

      <section className="glass flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[15px] font-semibold">{sp.show === "past" ? "Ended or revoked" : "Active free access"}</h2>
          <a href="/admin/members" aria-current={sp.show !== "past"} className="min-h-[34px] rounded-full border border-white/9 px-3 py-1.5 text-[13px] text-muted aria-[current=true]:border-brand-bright/40 aria-[current=true]:bg-brand/16 aria-[current=true]:text-brand-soft">
            Active ({active.length})
          </a>
          <a href="/admin/members?show=past" aria-current={sp.show === "past"} className="min-h-[34px] rounded-full border border-white/9 px-3 py-1.5 text-[13px] text-muted aria-[current=true]:border-brand-bright/40 aria-[current=true]:bg-brand/16 aria-[current=true]:text-brand-soft">
            Past ({past.length})
          </a>
        </div>
        {list.length === 0 ? (
          <p className="text-sm text-faint">Nothing here yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-faint">
                  <th scope="col" className="py-2 pr-3 font-medium">Email</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Plan</th>
                  <th scope="col" className="py-2 pr-3 font-medium">{sp.show === "past" ? "Ended" : "Ends"}</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Account</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Note</th>
                  <th scope="col" className="py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((g) => {
                  const u = userByEmail.get(g.email);
                  return (
                    <tr key={g.id} className="border-t border-line">
                      <td className="py-2.5 pr-3">{g.email}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{planById(g.plan)?.name.replace("Echelon ", "") ?? g.plan}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-muted">
                        {g.revokedAt ? `Revoked ${date(g.revokedAt)}` : g.endsAt ? date(g.endsAt) : "No end date"}
                      </td>
                      <td className="py-2.5 pr-3 text-muted">{u ? (u.discordUsername ? `Joined · @${u.discordUsername}` : "Joined") : "Not signed up yet"}</td>
                      <td className="py-2.5 pr-3 text-muted">{g.note ?? ""}</td>
                      <td className="py-2.5 text-right">
                        {isActive(g) && (
                          <form action={revokeGrant}>
                            <input type="hidden" name="id" value={g.id} />
                            <button className="btn btn-danger min-h-[34px] text-[13px]">Revoke</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
