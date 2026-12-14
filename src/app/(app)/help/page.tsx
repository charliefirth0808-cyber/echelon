import { PageHeader } from "@/components/page";

export const metadata = { title: "Help & Support" };

const FAQ = [
  {
    q: "Does Echelon ever see my store password?",
    a: "No. You sign in on Shopify's or eBay's own page and approve access. Echelon receives an access token, encrypts it and stores it. You can disconnect at any time.",
  },
  {
    q: "Which platforms are supported?",
    a: "Shopify and eBay come first. WooCommerce and Etsy follow. Amazon and TikTok Shop need those companies to approve Echelon as a developer before stores can connect.",
  },
  {
    q: "Is \"estimated profit\" exact?",
    a: "It uses the sales data your stores send plus the costs you enter. Anything you typed in or that Echelon estimated is labeled, so you can tell it apart from synced data.",
  },
  {
    q: "What happens to my data if I cancel?",
    a: "Your data stays yours. You can disconnect stores or delete your account from Settings, which removes everything, including stored access tokens.",
  },
];

export default function HelpPage() {
  return (
    <>
      <PageHeader title="Help & Support" subtitle="Questions? Ask in the Echelon Discord support channel." />
      <div className="flex flex-col gap-3">
        {FAQ.map((f) => (
          <details key={f.q} className="glass group p-5">
            <summary className="cursor-pointer list-none font-semibold marker:hidden">{f.q}</summary>
            <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
          </details>
        ))}
      </div>
    </>
  );
}
