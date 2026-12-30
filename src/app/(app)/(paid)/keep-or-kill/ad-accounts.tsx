import { adsEnabled } from "@/lib/ads/connect";
import { SYNC_PLATFORMS } from "@/lib/ads/platforms";
import type { AdAccountRow } from "@/lib/ads/store";
import { disconnectAccount, setAccountEnabled, syncAccount } from "./actions";

const ago = (d: Date | null) => {
  if (!d) return "not yet";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/** Connect buttons and the member's connected ad accounts, at the top of the Ad Tracker. */
export function AdAccounts({ accounts, back }: { accounts: AdAccountRow[]; back: string }) {
  const Hidden = ({ id }: { id: string }) => (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
    </>
  );
  return (
    <section className="glass flex flex-col gap-4 p-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[240px] flex-1">
          <h2 className="font-display text-lg font-semibold">Ad accounts</h2>
          <p className="mt-1 text-xs text-muted">
            Connect an ad account and its ads show up below by themselves, with each day&apos;s spend, orders and sales. They update once a day and whenever you press Sync now. Echelon can only read your ads. It can&apos;t change or pause them.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {SYNC_PLATFORMS.map((p) =>
            adsEnabled(p.id) ? (
              <form key={p.id} action={`/api/integrations/marketing/${p.id}/start`} method="post">
                <button className="btn btn-primary min-h-10">Connect {p.name}</button>
              </form>
            ) : (
              <span key={p.id} className="btn min-h-10 cursor-not-allowed opacity-60" title={`${p.name} has to approve Echelon's app before accounts can connect`}>
                {p.name}: coming soon
              </span>
            ),
          )}
        </div>
      </div>

      {accounts.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {accounts.map((a) => {
            const p = SYNC_PLATFORMS.find((x) => x.id === a.platform);
            const broken = a.status !== "connected";
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-[220px] flex-1">
                  <p className="font-medium">
                    {a.name} <span className="text-xs font-normal text-faint">· {p?.name ?? a.platform}</span>
                  </p>
                  <p className={`text-xs ${broken && a.enabled ? "text-warn" : "text-muted"}`}>
                    {!a.enabled
                      ? "Switched off. Nothing is pulled from it."
                      : a.status === "needs_reauth"
                        ? `Access ran out. Press Connect ${p?.name ?? ""} to sign in again.`
                        : broken
                          ? `Last update failed: ${a.lastError ?? "unknown reason"}`
                          : `Updated ${ago(a.lastSyncedAt)}`}
                    {a.enabled && a.currency !== "USD" ? ` · Amounts are in ${a.currency} and shown as dollars.` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {a.enabled && a.status !== "needs_reauth" && (
                    <form action={syncAccount}>
                      <Hidden id={a.id} />
                      <button className="btn min-h-9 text-[13px]">Sync now</button>
                    </form>
                  )}
                  <form action={setAccountEnabled}>
                    <Hidden id={a.id} />
                    <input type="hidden" name="on" value={a.enabled ? "false" : "true"} />
                    <button className={`btn min-h-9 text-[13px] ${a.enabled ? "" : "btn-primary"}`}>{a.enabled ? "Switch off" : "Track this account"}</button>
                  </form>
                  <details>
                    <summary className="btn min-h-9 cursor-pointer list-none text-[13px] text-danger">Disconnect</summary>
                    <form action={disconnectAccount} className="mt-2 flex max-w-[280px] flex-col gap-2 text-xs text-muted">
                      <Hidden id={a.id} />
                      <span>Echelon forgets this account&apos;s access. Its ads and their numbers stay here, and stop updating.</span>
                      <button className="btn self-start border-danger/40 text-danger">Yes, disconnect</button>
                    </form>
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
