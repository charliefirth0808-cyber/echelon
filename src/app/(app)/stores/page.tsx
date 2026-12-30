import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page";
import { EbayConnectForm, PlatformCatalog, ShopifyConnectForm } from "@/components/platform-catalog";
import { platformById } from "@/integrations/registry";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Stores" };

const MESSAGES: Record<string, { text: string; ok?: boolean }> = {
  connected: { text: "Store connected. Your orders and products are syncing now: refresh in a minute to see them.", ok: true },
  not_configured: { text: "Shopify connections aren't switched on yet." },
  bad_request: { text: "That request didn't come from Shopify. Start again from this page." },
  bad_signature: { text: "Shopify's signature didn't match. Check that SHOPIFY_CLIENT_SECRET in Vercel is the app's Client secret, then redeploy." },
  bad_shop: { text: "That doesn't look like a Shopify store address. It ends in .myshopify.com." },
  expired: { text: "That connection attempt expired. Please try again." },
  token_failed: { text: "Shopify didn't hand over access. Please try again." },
  missing_scopes: { text: "Echelon needs read access to orders, products, customers and inventory. Please approve all of them." },
  setup_failed: { text: "The store connected, but setup failed. Use Sync now, or reconnect." },
  rate_limited: { text: "Too many attempts. Try again in a little while." },
};

const ago = (d: Date | null) => {
  if (!d) return "never";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

export default async function StoresPage({ searchParams }: { searchParams: Promise<{ shopify?: string; ebay?: string; sync?: string; disconnected?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  // Select only display columns: encrypted tokens never leave the server.
  const stores = await db
    .select({
      id: schema.stores.id,
      platform: schema.stores.platform,
      externalId: schema.stores.externalId,
      name: schema.stores.name,
      status: schema.stores.status,
      lastSyncedAt: schema.stores.lastSyncedAt,
      lastError: schema.stores.lastError,
      isDemo: schema.stores.isDemo,
    })
    .from(schema.stores)
    .where(eq(schema.stores.userId, user.id))
    .orderBy(desc(schema.stores.createdAt));

  const EBAY: Record<string, { text: string; ok?: boolean }> = {
    connected: { text: "eBay account connected. Your orders are syncing now: refresh in a minute to see them.", ok: true },
    declined: { text: "eBay access wasn't approved, so nothing was connected." },
    not_configured: { text: "eBay connections aren't switched on yet." },
    bad_request: { text: "That request didn't come from eBay. Start again from this page." },
    expired: { text: "That connection attempt expired. Please try again." },
    token_failed: { text: "eBay didn't hand over access. Please try again." },
    setup_failed: { text: "eBay connected, but Echelon couldn't read the account. Please try again." },
  };
  const msg = sp.ebay ? EBAY[sp.ebay] : sp.shopify ? MESSAGES[sp.shopify] : sp.sync ? { text: "Sync started. Refresh in a minute.", ok: true } : sp.disconnected ? { text: "Store disconnected and its synced data deleted.", ok: true } : undefined;

  return (
    <>
      <PageHeader
        title="Stores"
        subtitle="Stores connect through each platform's official sign-in. Echelon never asks for your store passwords."
        actions={
          <Link href="#platforms" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" /> Add store
          </Link>
        }
      />
      {msg && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${msg.ok ? "border-brand/30 bg-brand/10 text-brand-soft" : "border-warn/30 bg-warn/10 text-warn"}`}>
          {msg.text}
        </p>
      )}
      {stores.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3.5">
          {stores.map((s) => {
            const p = platformById(s.platform)!;
            const live = !s.isDemo && (s.platform === "shopify" || s.platform === "ebay");
            return (
              <div key={s.id} className="glass flex flex-col gap-3 p-[18px]">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-[11px] bg-white/6 text-[17px] font-bold" style={{ color: p.tint }}>
                    {p.letter}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate font-semibold">
                      {s.name}
                      {s.isDemo && <span className="rounded-full bg-warn/10 px-2 py-0.5 text-[11px] font-semibold text-warn">Demo</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {p.name} · {s.status.replace("_", " ")}
                      {live && ` · synced ${ago(s.lastSyncedAt)}`}
                    </p>
                  </div>
                </div>
                {live && s.lastError && s.status !== "connected" && <p className="text-xs text-warn">{s.lastError}</p>}
                {live && (s.status === "needs_reauth" || s.status === "disconnected") &&
                  (s.platform === "ebay" ? <EbayConnectForm label="Reconnect" /> : <ShopifyConnectForm shop={s.externalId} label="Reconnect" />)}
                {live && (
                  <div className="flex flex-wrap items-center gap-2">
                    {s.status !== "needs_reauth" && s.status !== "disconnected" && (
                      <form action={`/api/stores/${s.id}/sync`} method="post">
                        <button className="btn">Sync now</button>
                      </form>
                    )}
                    <details className="group">
                      <summary className="btn cursor-pointer list-none text-danger">Disconnect</summary>
                      <form action={`/api/stores/${s.id}/disconnect`} method="post" className="mt-2 flex flex-col gap-2 text-xs text-muted">
                        <span>This removes Echelon from the store (or eBay account) and deletes its synced orders, products and customers.</span>
                        <button className="btn self-start border-danger/40 text-danger">Yes, disconnect and delete</button>
                      </form>
                    </details>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="glass px-5 py-4 text-sm text-muted">No stores connected yet.</p>
      )}
      <h2 id="platforms" className="scroll-mt-20 font-display text-lg font-semibold">Add a store</h2>
      <p className="-mt-2 text-sm text-muted">Pick a platform. You&apos;ll sign in on that platform&apos;s own page and approve access, and Echelon stores an encrypted access token.</p>
      <PlatformCatalog />
    </>
  );
}
