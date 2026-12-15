import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth/session";
import { PLANS } from "@/lib/billing/plans";
import { env } from "@/lib/env";
import { ComingSoon } from "@/components/launch/coming-soon";
import { canSeeFullSite } from "@/lib/launch";

export const metadata = {
  title: { absolute: "Echelon · Build your store alongside people building theirs" },
  description:
    "A free Discord community for people starting and growing online stores, with a step-by-step course and a dashboard for every store you run.",
};

const DISCORD = "https://discord.gg/x8QcDbWVK2";

function Tick({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span aria-hidden="true" className="mt-[7px] h-1.5 w-2.5 shrink-0 -rotate-45 border-b-2 border-l-2 border-brand-bright" />
      <span>{children}</span>
    </li>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <span className="text-[13px] font-semibold tracking-wide text-brand-soft">{children}</span>;
}

const H2 = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <h2 className={`font-display text-[30px] font-semibold leading-[1.1] tracking-tight sm:text-[38px] ${className}`}>{children}</h2>
);

const MODULES = [
  ["Mindset and setup", "What to expect, how much to budget, and setting up properly."],
  ["Finding products", "How to research, validate and price a product."],
  ["Building the store", "A clean, mobile-first store and product pages that convert."],
  ["Ads and content", "Creating, testing and reading results without burning money."],
  ["Running and scaling", "Profit tracking, operations and what to do once it works."],
];

const FAQ = [
  ["Is the community really free?", "Yes. The Discord, the channels, the weekly challenges and the templates are free. The course and dashboard are optional paid plans."],
  ["How do I watch the course?", "Sign in to your Echelon account and open Course. Lessons are added over time and announced in the Discord."],
  ["Does the dashboard need my store password?", "No. You connect through Shopify's and eBay's own sign-in pages, and you can disconnect anytime."],
  ["How do I cancel or switch plans?", "From the Membership page in your account. You keep access until the end of the month you've paid for."],
];

export default async function Home() {
  if (!(await canSeeFullSite())) return <ComingSoon />;
  const user = await getCurrentUser();
  const lessonVideo = env().LESSON1_VIDEO_URL ?? "/home/lesson-01.mp4";
  const plans = [PLANS.find((p) => p.id === "commerce")!, PLANS.find((p) => p.id === "course")!, PLANS.find((p) => p.id === "bundle")!];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-ink/85 backdrop-blur">
        <div className="mx-auto flex min-h-[68px] max-w-[1200px] flex-wrap items-center gap-x-7 gap-y-2 px-5 py-2">
          <Link href="/" className="flex items-center gap-2.5 text-fg">
            <LogoMark />
            <span className="font-display text-base font-bold tracking-[0.22em]">ECHELON</span>
          </Link>
          <nav aria-label="Main" className="hidden flex-wrap gap-6 text-[15px] md:flex">
            {[
              ["#course", "Course"],
              ["#dashboard", "Dashboard"],
              ["#plans", "Plans"],
              ["#community", "Community"],
              ["#faq", "FAQ"],
            ].map(([h, l]) => (
              <a key={h} href={h} className="text-muted hover:text-fg">
                {l}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {user ? (
              <Link href="/app" className="btn btn-primary">
                Open Echelon
              </Link>
            ) : (
              <>
                <Link href="/login" className="btn border-transparent bg-transparent">
                  Log in
                </Link>
                <a href="#plans" className="btn btn-primary">
                  Get started
                </a>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-5">
        <section className="flex flex-wrap items-center gap-12 pb-16 pt-14 sm:pt-20">
          <div className="flex flex-[1_1_420px] flex-col gap-5">
            <span className="self-start rounded-full border border-brand-bright/30 bg-brand/12 px-3 py-1 text-[13px] font-semibold text-brand-soft">
              Free community · Course · Store dashboard
            </span>
            <h1 className="font-display text-[40px] font-semibold leading-[1.05] tracking-tight sm:text-[54px]">
              Build your store alongside people building theirs.
            </h1>
            <p className="max-w-[34em] text-lg text-muted">
              Echelon is a free Discord community for people starting and growing online stores, with a step-by-step course and a dashboard that puts every store you run in one place.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="#plans" className="btn btn-primary min-h-12 px-6">
                See plans
              </a>
              <a href={DISCORD} className="btn min-h-12 px-6">
                Join the free Discord
              </a>
            </div>
            <p className="text-sm text-faint">Free to join. No income promises. Cancel paid plans anytime.</p>
          </div>
          <figure className="m-0 min-w-0 flex-[1_1_520px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/home/dashboard.jpg"
              width={1192}
              height={760}
              alt="Echelon Dashboard showing revenue, orders and profit across three stores"
              className="h-auto w-full rounded-2xl border border-white/10 shadow-[0_40px_90px_rgba(0,0,0,0.55)]"
            />
            <figcaption className="mt-2.5 text-[13px] text-faint">Echelon Dashboard, shown with sample data.</figcaption>
          </figure>
        </section>

        <section id="lesson" className="flex flex-wrap items-center gap-10 border-t border-line py-16">
          <div className="flex flex-[1_1_340px] flex-col gap-3.5">
            <Eyebrow>FREE LESSON</Eyebrow>
            <H2>Watch Lesson 1 free</H2>
            <p className="text-muted">Dropshipping: the honest truth. A 3.5-minute look at what it really takes, before you spend a dollar.</p>
          </div>
          <div className="min-w-0 flex-[1.4_1_520px]">
            {lessonVideo ? (
              <video
                controls
                playsInline
                preload="metadata"
                poster="/home/lesson-01-thumbnail.jpg"
                className="aspect-video w-full rounded-2xl border border-white/10 bg-black shadow-[0_30px_80px_rgba(0,0,0,0.5)]"
              >
                <source src={lessonVideo} type="video/mp4" />
              </video>
            ) : (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/home/lesson-01-thumbnail.jpg" width={1920} height={1080} alt="Lesson 1: What they don't show you about dropshipping" className="aspect-video w-full rounded-2xl border border-white/10 object-cover" />
                <span className="absolute bottom-4 left-4 rounded-full bg-ink/85 px-3 py-1.5 text-[13px] text-muted">Video coming to this page soon</span>
              </div>
            )}
          </div>
        </section>

        <section id="offer" className="border-t border-line py-16">
          <H2 className="mb-2.5">Five ways Echelon helps</H2>
          <p className="mb-8 max-w-[40em] text-muted">Start with the free community. Add the course, the dashboard or the tools when you need them.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6 [&>*]:lg:col-span-2 [&>*:nth-child(4)]:lg:col-start-2">
            {[
              ["FREE", "The community", "Store help, product research, ad breakdowns, honest store feedback, progress journals and weekly challenges."],
              ["$20 / MONTH", "Echelon Course", "Video lessons in order, from mindset and setup to scaling, drawn from real experience building stores."],
              ["$10 / MONTH", "Echelon Dashboard", "Connect your Shopify stores and eBay accounts and see revenue, orders and real profit in one view."],
              ["$20 / $40 ONE-TIME", "Store website themes", "A full ready-made store theme for $20, or one built around your product for $40. Ordered through the Discord."],
              ["$15 ONE-TIME · COMING SOON", "Claude Command Center", "A desktop project tool with Claude built in, for planning and running your store work in one place."],
            ].map(([tag, title, body]) => (
              <div key={title} className="glass flex flex-col gap-2.5 p-6">
                <Eyebrow>{tag}</Eyebrow>
                <h3 className="font-display text-[22px] font-semibold">{title}</h3>
                <p className="text-[15px] text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="course" className="flex flex-wrap gap-12 border-t border-line py-16">
          <div className="flex flex-[1_1_360px] flex-col gap-4">
            <Eyebrow>ECHELON COURSE</Eyebrow>
            <H2>A clear path from first idea to first sale</H2>
            <p className="text-muted">Watch lessons in your Echelon account, track your progress, and ask questions in the private course channels.</p>
            <ul className="flex flex-col gap-2.5 text-[#C9CED6]">
              <Tick>New lessons added over time</Tick>
              <Tick>COURSE MEMBER role in Discord</Tick>
              <Tick>Monthly, cancel anytime</Tick>
            </ul>
          </div>
          <ol className="glass m-0 flex-[1_1_460px] list-none p-2">
            {MODULES.map(([t, d], i) => (
              <li key={t} className="flex gap-4 border-b border-white/6 p-4 last:border-0">
                <b className="font-display text-brand-bright">{i + 1}</b>
                <span>
                  <b>{t}</b>
                  <br />
                  <span className="text-[15px] text-muted">{d}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="w-full"><video src="/home/product-course.mp4" poster="/home/product-course.jpg" controls playsInline preload="none" aria-label="Echelon Course guide video" className="aspect-video w-full rounded-2xl border border-white/10 bg-black" /></div>
        </section>

        <section id="dashboard" className="flex flex-wrap-reverse items-center gap-12 border-t border-line py-16">
          <div className="w-full min-w-0 flex-[1.3_1_520px]"><video src="/home/product-dashboard.mp4" poster="/home/product-dashboard.jpg" controls playsInline preload="none" aria-label="Echelon Dashboard guide video" className="aspect-video w-full rounded-2xl border border-white/10 bg-black" /></div>
          <div className="flex flex-[1_1_340px] flex-col gap-4">
            <Eyebrow>ECHELON DASHBOARD</Eyebrow>
            <H2>Every store. One dashboard.</H2>
            <ul className="flex flex-col gap-2.5 text-[#C9CED6]">
              <Tick>Combined revenue, orders and profit across all your stores</Tick>
              <Tick>Compare stores and platforms side by side</Tick>
              <Tick>Any date range, compared with the period before</Tick>
              <Tick>Connects through Shopify and eBay sign-in, never your password</Tick>
            </ul>
          </div>
        </section>

        <section id="plans" className="border-t border-line py-16">
          <H2 className="mb-2.5">Plans</H2>
          <p className="mb-8 text-muted">The community stays free. Billed monthly through Stripe. Cancel anytime from your account.</p>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
            {plans.map((p) => {
              const best = p.id === "bundle";
              return (
                <div key={p.id} className={`glass flex flex-col gap-3.5 p-6 ${best ? "border-brand-bright/40 bg-brand/6" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-[21px] font-semibold">{best ? "All-Access" : p.name}</h3>
                    {best && <span className="rounded-full bg-brand/16 px-2.5 py-0.5 text-xs font-semibold text-brand-soft">Best value</span>}
                  </div>
                  <p className="font-display text-[44px] font-semibold leading-none">
                    {p.price}
                    <span className="font-sans text-[15px] font-medium text-muted"> / month</span>
                  </p>
                  <ul className="flex flex-1 flex-col gap-2 text-[15px] text-[#C9CED6]">
                    {p.features.map((f) => (
                      <Tick key={f}>{f}</Tick>
                    ))}
                  </ul>
                  <Link href={`/join?plan=${p.id}`} className={`btn min-h-12 ${best ? "btn-primary" : ""}`}>
                    {p.id === "commerce" ? "Get the Dashboard" : p.id === "course" ? "Get the Course" : "Get All-Access"}
                  </Link>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-6 rounded-2xl border border-[#c9a227]/35 bg-[#c9a227]/[0.06] p-6">
            <div className="flex min-w-[260px] flex-[2_1_360px] flex-col gap-2">
              <span className="text-[13px] font-semibold tracking-wide text-[#e6c766]">ADD-ON · WORKS WITH ANY PLAN</span>
              <h3 className="font-display text-[24px] font-semibold">Echelon Inner Circle</h3>
              <p className="text-[15px] text-muted">
                Weekly product picks and winning ads breakdowns, a monthly live call with store hot seats, priority answers, accountability pods, 25% off services,
                the member toolkit, giveaways and early access.
              </p>
            </div>
            <div className="flex flex-[1_1_200px] flex-col items-start gap-2">
              <p className="font-display text-[40px] font-semibold leading-none">
                $15<span className="font-sans text-[15px] font-medium text-muted"> / month</span>
              </p>
              <p className="text-[13px] text-[#e6c766]">Founding price for the first 50 members, then $25.</p>
              <Link href="/join?plan=circle" className="btn btn-primary min-h-12">
                Join the Inner Circle
              </Link>
            </div>
            <div className="w-full"><video src="/home/product-circle.mp4" poster="/home/product-circle.jpg" controls playsInline preload="none" aria-label="Inner Circle guide video" className="aspect-video w-full rounded-2xl border border-white/10 bg-black" /></div>
          </div>
          <div id="seo" className="relative mt-4 flex flex-wrap items-center gap-6 rounded-2xl border-2 border-brand-bright/60 bg-brand/10 p-6 shadow-[0_0_40px_-12px] shadow-brand-bright/50">
            <span className="absolute -top-3 left-6 rounded-full bg-brand-bright px-3 py-1 text-xs font-bold tracking-wide text-[#06130e]">COMING SOON</span>
            <div className="flex min-w-[260px] flex-[2_1_360px] flex-col gap-2">
              <span className="text-[13px] font-semibold tracking-wide text-brand-soft">ADD-ON · WORKS WITH ANY PLAN</span>
              <h3 className="font-display text-[24px] font-semibold">Echelon SEO Autopilot</h3>
              <p className="text-[15px] text-muted">Get found on Google and AI tools like ChatGPT, without doing the work yourself.</p>
              <ul className="flex flex-col gap-1.5 text-[15px] text-[#C9CED6]">
                <Tick>A new blog post for your store every day. You approve it first.</Tick>
                <Tick>Better product titles, descriptions and image text in one click</Tick>
                <Tick>A weekly check of whether ChatGPT and other AI tools recommend your store</Tick>
              </ul>
            </div>
            <div className="flex flex-[1_1_200px] flex-col items-start gap-2">
              <p className="font-display text-[40px] font-semibold leading-none">
                $20<span className="font-sans text-[15px] font-medium text-muted"> / month</span>
              </p>
              <p className="text-[13px] text-brand-soft">Launching soon. Get notified in Discord.</p>
              <a href={DISCORD} className="btn btn-primary min-h-12">
                Get notified
              </a>
            </div>
            <div className="w-full"><video src="/home/product-seo.mp4" poster="/home/product-seo.jpg" controls playsInline preload="none" aria-label="SEO Autopilot guide video" className="aspect-video w-full rounded-2xl border border-white/10 bg-black" /></div>
          </div>
          <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4">
            <div className="glass flex flex-wrap items-center gap-3.5 px-6 py-5">
              <div className="flex-[1_1_200px]">
                <b>Claude Command Center · $15 one-time</b>
                <p className="text-[15px] text-muted">Desktop project tool with Claude built in. Coming soon.</p>
              </div>
              <a href={DISCORD} className="btn">
                Get notified
              </a>
            </div>
            <div className="glass flex flex-wrap items-center gap-3.5 px-6 py-5">
              <div className="flex-[1_1_200px]">
                <b>Store website themes · $20 / $40</b>
                <p className="text-[15px] text-muted">A full theme, or one built around your product.</p>
              </div>
              <a href={DISCORD} className="btn">
                Order in Discord
              </a>
            </div>
          </div>
        </section>

        <section id="community" className="border-t border-line py-16">
          <div className="glass flex flex-wrap items-center gap-7 border-brand-bright/30 bg-brand/6 p-8 sm:p-10">
            <div className="flex flex-[1_1_420px] flex-col gap-2.5">
              <h2 className="font-display text-[28px] font-semibold leading-[1.1] sm:text-[34px]">No guarantees, no fake screenshots.</h2>
              <p className="text-muted">
                Most new stores don&apos;t make money right away. Echelon is built around honest numbers: what things cost, what happened, and what people learned. The community is free and always will be.
              </p>
            </div>
            <a href={DISCORD} className="btn btn-primary min-h-12 px-6">
              Join the free Discord
            </a>
          </div>
        </section>

        <section id="faq" className="max-w-[820px] border-t border-line py-16">
          <H2 className="mb-4">Questions</H2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="border-b border-line py-1.5">
              <summary className="cursor-pointer list-none py-3.5 font-semibold">{q}</summary>
              <p className="pb-3.5 text-muted">{a}</p>
            </details>
          ))}
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-7 gap-y-3 px-5 py-7 text-sm text-faint">
          <span className="font-display font-bold tracking-[0.22em] text-fg">ECHELON</span>
          <span>© 2026 Echelon</span>
          <Link href="/login" className="hover:text-fg">
            Log in
          </Link>
          <a href="#plans" className="hover:text-fg">
            Plans
          </a>
          <Link href="/privacy" className="hover:text-fg">
            Privacy
          </Link>
          <span>Payments by Stripe. Not affiliated with Shopify, eBay or Discord.</span>
        </div>
      </footer>
    </div>
  );
}
