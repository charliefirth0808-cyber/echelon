import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Link2, Store } from "lucide-react";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Dashboard" };

const STATS = [
  "Total revenue",
  "Total orders",
  "Estimated profit",
  "Average order value",
  "Customers",
  "Products",
  "Conversion rate",
  "Refunds",
];

function timeAgo(d: Date) {
  const s = Math.max(1, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export default async function DashboardPage() {
  const user = await requireUser();
  const [stores, activity] = await Promise.all([
    db.select({ id: schema.stores.id }).from(schema.stores).where(eq(schema.stores.userId, user.id)),
    db
      .select()
      .from(schema.activityEvents)
      .where(eq(schema.activityEvents.userId, user.id))
      .orderBy(desc(schema.activityEvents.createdAt))
      .limit(8),
  ]);
  const hasStores = stores.length > 0;
  const first = (user.name || "").split(" ")[0];

  return (
    <>
      <PageHeader title={first ? `Welcome, ${first}` : "Dashboard"} subtitle="Every store, one view." />

      {!hasStores && (
        <section className="glass flex flex-wrap items-center gap-5 border-brand/25 p-6">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand/12 text-brand-soft">
            <Store size={22} aria-hidden="true" />
          </span>
          <div className="min-w-[240px] flex-1">
            <h2 className="font-display text-lg font-semibold">Connect your first store</h2>
            <p className="text-sm text-muted">
              Your numbers appear here once a store is connected. Shopify and eBay come first.
            </p>
          </div>
          <Link href="/stores/add" className="btn btn-primary">
            <Link2 size={16} aria-hidden="true" /> Connect a store
          </Link>
        </section>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3.5">
        {STATS.map((label) => (
          <div key={label} className="glass flex flex-col gap-2.5 p-[18px]">
            <span className="text-[13px] text-muted">{label}</span>
            <span className="font-display text-[26px] font-semibold text-faint">—</span>
            <span className="text-xs text-faint">{hasStores ? "Waiting for first sync" : "No store connected"}</span>
          </div>
        ))}
      </div>

      <section className="glass flex flex-col gap-3 p-5">
        <h2 className="text-[15px] font-semibold">Recent activity</h2>
        {activity.length === 0 ? (
          <p className="text-sm text-faint">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {activity.map((a) => (
              <li key={a.id} className="flex items-center gap-3 text-sm">
                <span
                  className={`size-2 shrink-0 rounded-full ${a.level === "error" ? "bg-danger" : a.level === "warn" ? "bg-warn" : "bg-brand-bright"}`}
                  aria-hidden="true"
                />
                <span className="flex-1">{a.message}</span>
                <time className="text-xs text-faint" dateTime={a.createdAt.toISOString()}>
                  {timeAgo(a.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
