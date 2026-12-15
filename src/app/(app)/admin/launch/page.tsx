import { Rocket, EyeOff } from "lucide-react";
import { PageHeader } from "@/components/page";
import { requireAdmin } from "@/lib/admin";
import { isLaunched, launchedAt } from "@/lib/launch";
import { setLaunch } from "./actions";

export const metadata = { title: "Launch" };

export default async function LaunchPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const live = await isLaunched();
  const since = await launchedAt();

  return (
    <>
      <PageHeader title="Launch" subtitle="Control what the public sees. You can always see the full site while you're signed in as an admin." />

      {sp.done === "live" && <p className="glass border-brand/40 px-5 py-3 text-sm">Echelon is live. Everyone can now see the full website, sign up and subscribe.</p>}
      {sp.done === "soon" && <p className="glass px-5 py-3 text-sm">The coming-soon page is back on. Sign-ups and checkout are closed.</p>}
      {sp.error === "confirm" && <p className="glass border-red-500/40 px-5 py-3 text-sm text-red-300">Type RELEASE in the box to confirm.</p>}

      <section className={`glass flex flex-col gap-5 p-7 ${live ? "border-brand/40" : ""}`}>
        <div className="flex items-center gap-3">
          <span className={`h-3 w-3 rounded-full ${live ? "bg-brand-bright shadow-[0_0_14px] shadow-brand-bright" : "bg-amber-400"}`} />
          <h2 className="font-display text-xl font-semibold">{live ? "Live: the full site is public" : "Coming soon: the public sees a placeholder"}</h2>
        </div>

        {live ? (
          <>
            <p className="max-w-[60ch] text-sm text-muted">
              Released{since ? ` on ${since.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}` : ""}. Turning coming-soon back on hides the website, closes sign-ups and checkout, and sends members who aren&apos;t admins back to the coming-soon page. Existing subscriptions keep billing.
            </p>
            <form action={setLaunch}>
              <input type="hidden" name="on" value="false" />
              <button className="btn">
                <EyeOff size={16} aria-hidden="true" /> Switch back to coming soon
              </button>
            </form>
          </>
        ) : (
          <>
            <ul className="flex flex-col gap-1.5 text-sm text-muted">
              <li>• Visitors to the website see &quot;Coming soon · estimated 1–3 months&quot; and a Join the Discord button.</li>
              <li>• Sign-up, plan checkout and the app are closed to everyone except admins.</li>
              <li>• Releasing opens the full homepage, sign-ups, checkout, dashboard and course straight away.</li>
            </ul>
            <form action={setLaunch} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="on" value="true" />
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted">Type RELEASE to confirm</span>
                <input name="confirm" autoComplete="off" className="input w-[200px]" placeholder="RELEASE" />
              </label>
              <button className="btn btn-primary min-h-12 px-6">
                <Rocket size={17} aria-hidden="true" /> Release Echelon
              </button>
            </form>
          </>
        )}
      </section>
    </>
  );
}
