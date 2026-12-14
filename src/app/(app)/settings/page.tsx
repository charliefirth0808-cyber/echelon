import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { discordEnabled } from "@/lib/env";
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

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ discord?: string }> }) {
  const user = await requireUser();
  const { discord } = await searchParams;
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
