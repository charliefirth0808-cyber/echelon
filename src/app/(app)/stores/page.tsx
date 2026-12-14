import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page";
import { PlatformCatalog } from "@/components/platform-catalog";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Connected Stores" };

export default async function StoresPage() {
  const user = await requireUser();
  // Select only display columns: encrypted tokens never leave the server.
  const stores = await db
    .select({
      id: schema.stores.id,
      platform: schema.stores.platform,
      name: schema.stores.name,
      status: schema.stores.status,
      lastSyncedAt: schema.stores.lastSyncedAt,
      lastError: schema.stores.lastError,
      isDemo: schema.stores.isDemo,
    })
    .from(schema.stores)
    .where(eq(schema.stores.userId, user.id))
    .orderBy(desc(schema.stores.createdAt));

  return (
    <>
      <PageHeader
        title="Connected Stores"
        subtitle="Stores connect through each platform's official sign-in. Echelon never asks for your store passwords."
        actions={
          <Link href="/stores/add" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" /> Add store
          </Link>
        }
      />
      {stores.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3.5">
          {stores.map((s) => {
            const p = platformById(s.platform)!;
            return (
              <div key={s.id} className="glass flex items-center gap-3 p-[18px]">
                <span className="flex size-10 items-center justify-center rounded-[11px] bg-white/6 text-[17px] font-bold" style={{ color: p.tint }}>
                  {p.letter}
                </span>
                <div className="flex-1">
                  <p className="flex items-center gap-2 font-semibold">
                    {s.name}
                    {s.isDemo && <span className="rounded-full bg-warn/10 px-2 py-0.5 text-[11px] font-semibold text-warn">Demo</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {p.name} · {s.status.replace("_", " ")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="glass px-5 py-4 text-sm text-muted">No stores connected yet.</p>
      )}
      <h2 className="font-display text-lg font-semibold">Platforms</h2>
      <PlatformCatalog />
    </>
  );
}
