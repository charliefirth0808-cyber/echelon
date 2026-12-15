import Link from "next/link";
import { CalendarDays, Crown, Download, Flame, Gift, Megaphone, MessageCircle, Percent, Rocket, Trophy, Users, Vote } from "lucide-react";
import { PageHeader } from "@/components/page";
import { requireUser } from "@/lib/auth/session";
import { hasEntitlement } from "@/lib/billing/access";
import { env } from "@/lib/env";

export const metadata = { title: "Inner Circle" };

const GOLD = "text-[#e6c766]";

const PERKS = [
  { icon: Flame, title: "Weekly product picks", body: "A short list of products every week with real ad data: who's running ads, for how long, price and margin.", where: "#weekly-product-picks" },
  { icon: Megaphone, title: "Winning ads breakdown", body: "The longest-running ads in a niche each week, and exactly why they work.", where: "#winning-ads" },
  { icon: CalendarDays, title: "Monthly live call", body: "Group Q&A plus hot seats: 2–3 member stores reviewed live. Submit yours to be picked.", where: "#hot-seat" },
  { icon: MessageCircle, title: "Priority answers", body: "Questions in the Inner Circle chat get answered first, within 24 hours.", where: "#ic-chat" },
  { icon: Users, title: "Accountability pods", body: "Small groups of 4–5 members who share weekly goals and check in on each other.", where: "#accountability-pods" },
  { icon: Percent, title: "25% off services", body: "Store themes, store audits and ad creative packs. Mention Inner Circle when you order in Discord.", where: "#website-services" },
  { icon: Gift, title: "Monthly giveaway", body: "Every member is entered automatically: free months, store audits or an ad pack.", where: "#ic-announcements" },
  { icon: Trophy, title: "Monthly challenge", body: "A new goal every month, like first to 10 sales, with a prize for the winner.", where: "#monthly-challenge" },
  { icon: Rocket, title: "Early access", body: "New lessons and dashboard features a week before everyone else.", where: "#ic-announcements" },
  { icon: Vote, title: "Vote on what's next", body: "Pick the next lessons and features Echelon builds.", where: "#vote-next" },
];

export default async function CirclePage() {
  const user = await requireUser();
  const member = await hasEntitlement(user, "circle");
  // #ic-announcements in the ECHELON server.
  const discord = `https://discord.com/channels/${env().DISCORD_GUILD_ID ?? ""}/1582473406484455679`;

  return (
    <>
      <PageHeader
        title="Inner Circle"
        subtitle={member ? "Your perks, all in one place." : "Get ahead, get help, save money: the private side of Echelon."}
        actions={
          member ? (
            <a href={discord} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
              Open the private channels
            </a>
          ) : (
            <Link href="/subscription#circle" className="btn btn-primary">
              Join for $15/month
            </Link>
          )
        }
      />
      {!member && (
        <section className="glass flex flex-wrap items-center gap-4 border-[#c9a227]/35 bg-[#c9a227]/5 p-5">
          <Crown size={28} className={GOLD} aria-hidden="true" />
          <div className="min-w-[240px] flex-1">
            <p className="font-semibold">Founding price: $15/month for the first 50 members</p>
            <p className="text-sm text-muted">Then $25/month. Founding members keep $15 for as long as they stay. Works with any plan, cancel anytime.</p>
          </div>
          <Link href="/subscription#circle" className="btn btn-primary">
            Join the Inner Circle
          </Link>
        </section>
      )}

      <section className="glass flex flex-wrap items-center gap-4 p-5">
        <Download size={22} className={GOLD} aria-hidden="true" />
        <div className="min-w-[240px] flex-1">
          <p className="font-semibold">The Inner Circle Toolkit</p>
          <p className="text-sm text-muted">Profit calculator, ad testing tracker, launch checklist and supplier message scripts. Opens in Excel or Google Sheets.</p>
        </div>
        {member ? (
          <a href="/api/circle/toolkit" className="btn">
            <Download size={15} aria-hidden="true" /> Download
          </a>
        ) : (
          <span className="badge bg-[#c9a227]/15 text-[#e6c766]">Members only</span>
        )}
      </section>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3.5">
        {PERKS.map((p) => (
          <div key={p.title} className="glass flex flex-col gap-2 p-5">
            <p.icon size={20} className={GOLD} aria-hidden="true" />
            <h2 className="font-display text-base font-semibold">{p.title}</h2>
            <p className="flex-1 text-sm text-muted">{p.body}</p>
            <p className="text-xs text-faint">In Discord: {p.where}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-faint">The INNER CIRCLE role is added automatically once your Discord is linked in Settings.</p>
    </>
  );
}
