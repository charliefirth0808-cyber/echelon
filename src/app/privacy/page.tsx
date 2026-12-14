import Link from "next/link";

export const metadata = { title: "Privacy Policy" };

const S = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h2 className="font-display text-xl font-semibold">{title}</h2>
    <div className="flex flex-col gap-2 text-[15px] leading-relaxed text-muted">{children}</div>
  </section>
);

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex max-w-[760px] flex-col gap-8 px-5 py-14">
      <Link href="/" className="text-sm text-brand-soft">
        ← Echelon
      </Link>
      <div>
        <h1 className="font-display text-4xl font-semibold">Privacy Policy</h1>
        <p className="mt-2 text-sm text-faint">Last updated December 14, 2026</p>
      </div>
      <S title="Who we are">
        <p>Echelon is a community, course and store dashboard for people running online stores. This policy covers the Echelon website and app, including the Echelon Dashboard and its Shopify app.</p>
      </S>
      <S title="What we collect">
        <p><b className="text-fg">Your account:</b> your name, email, password (stored only as a secure hash), time zone, and your Discord username if you link Discord.</p>
        <p><b className="text-fg">Billing:</b> payments are handled by Stripe. We keep your plan and subscription status; we never see or store your card number.</p>
        <p>
          <b className="text-fg">Connected stores:</b> when you connect a store, we sync its orders (amounts, dates, statuses, line items), products (title, price, cost, inventory, image) and,
          where the platform allows, the names and emails of customers on those orders. We use this only to show you your own dashboard.
        </p>
      </S>
      <S title="How we use it">
        <p>To run your account and dashboard, give you the Discord roles your plan includes, and keep the service secure. We don&apos;t sell your data or your customers&apos; data, and we don&apos;t use it for advertising.</p>
      </S>
      <S title="How we protect it">
        <p>Store access tokens are encrypted at rest. We never ask for your store passwords: you connect through each platform&apos;s own sign-in page and can disconnect anytime.</p>
      </S>
      <S title="Deleting data">
        <p>Disconnecting a store in Connected Stores deletes everything we synced from it. Uninstalling Echelon in Shopify cuts our access immediately, and Shopify then asks us to delete the store&apos;s data, which we do. Deleting your account in Settings removes your account and all its data.</p>
        <p>We act on Shopify&apos;s customer data and redaction requests for the stores connected to Echelon.</p>
      </S>
      <S title="Services we use">
        <p>Vercel (hosting), Neon (database), Stripe (payments), Discord (community and roles), and the store platforms you choose to connect.</p>
      </S>
      <S title="Contact">
        <p>Questions or requests: message a moderator in the Echelon Discord.</p>
      </S>
    </main>
  );
}
