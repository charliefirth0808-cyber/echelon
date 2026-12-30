import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { discordEnabled } from "@/lib/env";
import { getSettings } from "@/lib/notify";
import { unlinkDiscord } from "./actions";
import { DeleteAccountForm, ProfileForm } from "./forms";

export const metadata = { title: "Settings" };

const DISCORD_MSG: Record<string, string> = {
  linked: "Discord account linked.",
  cancelled: "Discord linking was cancelled.",
  expired: "That link expired. Try again.",
  invalid: "Discord sent back an invalid response. Try again.",
  failed: "Discord linking failed. Try again.",
  already_linked: "That Discord account is already linked to another Echelon account.",
  not_configured: "Discord isn't set up on this server yet (missing DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET).",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ discord?: string; notifications?: string }> }) {
  const user = await requireUser();
  const { discord, notifications } = await searchParams;
  const ns = await getSettings(user.id);
  const msg = discord ? DISCORD_MSG[discord] : undefined;
  const canLink = discordEnabled();

  return (
    <>
      <PageHeader title="Settings" />

      <section className="glass flex flex-col gap-4 p-6">
        <h2 className="text-[15px] font-semibold">Profile</h2>
        <ProfileForm name={user.name ?? ""} email={user.email} timezone={user.timezone} zones={["UTC", ...Intl.supportedValuesOf("timeZone")]} />
      </section>

      <section className="glass flex flex-col gap-4 p-6">
        <div>
          <h2 className="text-[15px] font-semibold">Discord</h2>
          <p className="text-sm text-muted">Link your Discord so your Echelon membership and role stay in sync with your subscription.</p>
        </div>
        {msg && (
          <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${discord === "linked" ? "border-brand/30 bg-brand/10 text-brand-soft" : "border-warn/30 bg-warn/10 text-warn"}`}>
            {msg}
          </p>
        )}
        {user.discordId ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              Linked as <b>@{user.discordUsername}</b>
            </span>
            <form action={unlinkDiscord}>
              <button className="btn">Unlink</button>
            </form>
          </div>
        ) : canLink ? (
          <a href="/api/auth/discord/start" className="btn btn-primary self-start">
            Link Discord account
          </a>
        ) : (
          <div className="flex flex-col gap-2">
            <button className="btn self-start" disabled>
              Link Discord account
            </button>
            <span className="text-xs text-faint">Available once the Discord application keys are added to the server.</span>
          </div>
        )}
      </section>

      <section id="notifications" className="glass flex flex-col gap-4 p-6">
        <div>
          <h2 className="text-[15px] font-semibold">Discord alerts &amp; reports</h2>
          <p className="mt-1 text-sm text-muted">
            The Echelon bot sends these as Discord DMs, from your real stores only.{" "}
            {user.discordId ? "Keep DMs from server members switched on for the Echelon server." : "Link your Discord account above to receive them."}
          </p>
        </div>
        {notifications === "saved" && <p role="status" className="text-sm text-brand-soft">Saved.</p>}
        <form action="/api/settings/notifications" method="post" className="flex flex-col gap-3 text-sm">
          {(
            [
              ["lowStock", "Low and out of stock", "When a product that's selling is about to run out."],
              ["refundSpike", "Refund spikes", "When refunds jump compared with your usual rate."],
              ["storeIssues", "Store problems", "When a store disconnects or stops syncing."],
              ["salesDrop", "Best seller slowing down", "When your top product's sales fall by half."],
              ["adAlerts", "Ads and profit", "When an ad drops to Kill in the Ad Tracker, or a day ends at a loss after ads and expenses."],
              ["lateOrders", "Late to ship", "When paid orders have waited 3 days or more without shipping."],
              ["weeklyReport", "Weekly report", "Every Monday: last week's revenue, orders, profit and top product."],
              ["dailyBrief", "Daily brief", "Every morning: yesterday's numbers and the 3 things worth doing today."],
              ["goalsPublic", "Share goal wins", "Post in #wins-and-milestones when you hit a monthly goal. Shows the goal, not your full numbers."],
            ] as const
          ).map(([name, title, body]) => (
            <label key={name} className="flex items-start gap-3">
              <input type="checkbox" name={name} defaultChecked={ns[name]} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
              <span>
                <span className="font-medium">{title}</span>
                <span className="block text-muted">{body}</span>
              </span>
            </label>
          ))}
          <div className="mt-2 border-t border-line pt-4">
            <label className="flex items-start gap-3">
              <input type="checkbox" name="milestones" defaultChecked={ns.milestones} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
              <span>
                <span className="font-medium">Milestone roles</span>
                <span className="block text-muted">Earn server roles like First Sale, 100 Orders and $1K Month, checked against your real sales. Off unless you turn it on, since roles show your sales level.</span>
              </span>
            </label>
            <label className="ml-7 mt-3 flex items-start gap-3">
              <input type="checkbox" name="milestonesPublic" defaultChecked={ns.milestonesPublic} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
              <span>
                <span className="font-medium">Announce them in #wins-and-milestones</span>
                <span className="block text-muted">Posts a short congrats with your milestone, never your exact numbers.</span>
              </span>
            </label>
          </div>
          <button className="btn btn-primary self-start">Save</button>
        </form>
      </section>

      <section className="glass flex flex-col gap-4 border-danger/25 p-6">
        <div>
          <h2 className="text-[15px] font-semibold text-danger">Delete account</h2>
          <p className="text-sm text-muted">
            Permanently deletes your account, connected stores, their access tokens and all synced data. This can&apos;t be undone.
          </p>
        </div>
        <DeleteAccountForm />
      </section>
    </>
  );
}
