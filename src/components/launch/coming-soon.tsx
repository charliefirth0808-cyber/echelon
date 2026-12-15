import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { ProductTabs } from "./product-tabs";

const DISCORD = "https://discord.gg/x8QcDbWVK2";

export function ComingSoon() {
  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_600px_at_75%_10%,rgba(16,185,129,.18),transparent_70%),radial-gradient(700px_500px_at_10%_90%,rgba(201,162,39,.08),transparent_70%)]" />
      <header className="relative mx-auto flex w-full max-w-[1120px] items-center justify-between px-5 py-6">
        <span className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-[0.2em]">
          <LogoMark /> ECHELON
        </span>
        <a href={DISCORD} className="btn">Join the Discord</a>
      </header>

      <section className="relative mx-auto flex w-full max-w-[1120px] flex-1 flex-col items-center justify-center gap-7 px-5 py-14 text-center">
        <span className="rounded-full border border-brand-bright/45 bg-brand/10 px-4 py-1.5 text-[13px] font-bold tracking-[0.18em] text-brand-soft">COMING SOON</span>
        <h1 className="max-w-[820px] font-display text-[44px] font-semibold leading-[1.02] tracking-tight sm:text-[68px]">
          Something big is being built for <span className="text-brand-bright">store owners.</span>
        </h1>
        <p className="max-w-[560px] text-[17px] text-muted">
          The Echelon website, dashboard and course are almost ready. The community is already open, so join the free Discord and be first in line.
        </p>
        <div className="flex flex-col items-center gap-2">
          <span className="text-[13px] font-semibold tracking-wide text-faint">ESTIMATED LAUNCH</span>
          <span className="font-display text-[34px] font-semibold">1–3 months</span>
        </div>
        <a href={DISCORD} className="btn btn-primary min-h-14 px-8 text-[17px] shadow-[0_0_40px_-8px] shadow-brand-bright/60">
          Join the free Discord
        </a>

        <div className="mt-10 flex w-full flex-col items-center gap-3">
          <span className="text-[13px] font-semibold tracking-wide text-brand-soft">START HERE · LESSON 1</span>
          <h2 className="font-display text-[28px] font-semibold tracking-tight sm:text-[36px]">The honest truth about dropshipping</h2>
          <video src="/home/lesson-01.mp4" poster="/home/lesson-01-thumbnail.jpg" controls playsInline preload="metadata" className="mt-2 aspect-video w-full max-w-[960px] rounded-2xl border border-line bg-black">
            Your browser can&apos;t play this video.
          </video>
        </div>

        <div className="mt-12 flex w-full flex-col items-center gap-5">
          <span className="text-[13px] font-semibold tracking-wide text-brand-soft">WHAT&apos;S COMING</span>
          <h2 className="font-display text-[28px] font-semibold tracking-tight sm:text-[36px]">Pick one to watch a 40-second guide</h2>
          <ProductTabs />
        </div>
      </section>

      <footer className="relative mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-faint">
        <span>© Echelon</span>
        <span className="flex gap-4">
          <Link href="/privacy" className="hover:text-fg">Privacy</Link>
          <Link href="/login" className="hover:text-fg">Team sign in</Link>
        </span>
      </footer>
    </main>
  );
}
