import type { StoreProfile } from "./types";

// Rule-based comparison of a member's store against one competitor. Pure: no DB, easy to test.

export interface MyProduct {
  id: string;
  title: string;
  priceCents: number;
  imageUrl: string | null;
  units30: number;
}
export interface TheirProduct {
  id: string;
  handle: string;
  title: string;
  priceCents: number;
  compareAtCents: number | null;
  imageUrl: string | null;
  publishedAt: Date | null;
  bestsellerRank: number | null;
  available: boolean;
}
export interface Change {
  kind: string;
  title: string;
  detail: string | null;
  at: Date;
}
export type Level = "high" | "medium" | "low";
export interface Finding {
  level: Level;
  title: string;
  detail: string;
  action?: string;
}
export interface Match {
  mine: MyProduct;
  theirs: TheirProduct;
  gap: number; // (mine - theirs) / theirs
  similarity: number;
}
export interface FactRow {
  label: string;
  them: string;
  you: string;
  edge: "them" | "you" | null;
}
export interface Analysis {
  matches: Match[];
  threats: Finding[];
  edges: Finding[];
  facts: FactRow[];
  bestsellers: (TheirProduct & { youSell: boolean })[];
  launches: TheirProduct[];
  launchCount: number;
  onSaleShare: number;
}

const STOP = new Set(
  "the a an and or for with of in on to by your you my our new best premium pro plus set kit pack pcs pc piece pieces 1 2 3 4 5 6 x mini large small medium xl xxl black white grey gray blue red green pink beige brown gold silver color colour edition version 2024 2025 2026 original official men mens women womens woman man unisex kid kids girl girls boy boys baby adult".split(" "),
);
const stem = (w: string) => (w.length > 4 && w.endsWith("es") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
/** Product name without variant details: "Men's Wool Runner - Grey (White Sole)" → "Men's Wool Runner". */
export function baseTitle(title: string) {
  const t = title.replace(/\([^)]*\)|\[[^\]]*\]/g, " ");
  const head = t.split(/\s[-–|]\s/)[0];
  return head.trim().split(/\s+/).length >= 2 ? head : t;
}
export function tokens(title: string) {
  return new Set(
    baseTitle(title)
      .toLowerCase()
      .replace(/'s\b/g, "")
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
      .map(stem),
  );
}
export function similarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return { score: 0, shared: 0 };
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return { score: shared / (a.size + b.size - shared), shared };
}
const isMatch = (s: { score: number; shared: number }) => s.score >= 0.5 || (s.shared >= 2 && s.score >= 0.3);

const $ = (c: number) => `$${(c / 100).toFixed(c % 100 === 0 ? 0 : 2)}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const ORDER: Record<Level, number> = { high: 0, medium: 1, low: 2 };

export function analyze(input: {
  name: string;
  mine: MyProduct[];
  theirs: TheirProduct[];
  them: StoreProfile | null;
  you: StoreProfile | null;
  aovCents: number | null;
  changes: Change[];
  now?: Date;
}): Analysis {
  const now = input.now ?? new Date();
  const { name, them, you } = input;
  const mine = input.mine.filter((p) => p.priceCents > 0);
  const theirs = input.theirs.filter((p) => p.priceCents > 0);
  const threats: Finding[] = [];
  const edges: Finding[] = [];

  // 1. Same products: price gaps.
  const theirTok = theirs.map((p) => ({ p, t: tokens(p.title) }));
  const matches: Match[] = [];
  for (const m of mine) {
    const mt = tokens(m.title);
    let best: { p: TheirProduct; s: { score: number; shared: number } } | null = null;
    for (const { p, t } of theirTok) {
      const s = similarity(mt, t);
      if (isMatch(s) && (!best || s.score > best.s.score)) best = { p, s };
    }
    if (best) matches.push({ mine: m, theirs: best.p, gap: (m.priceCents - best.p.priceCents) / best.p.priceCents, similarity: best.s.score });
  }
  matches.sort((a, b) => b.mine.units30 - a.mine.units30 || Math.abs(b.gap) - Math.abs(a.gap));
  const pricier = matches.filter((m) => m.gap >= 0.1);
  const cheaper = matches.filter((m) => m.gap <= -0.15);
  for (const m of pricier.slice(0, 3)) {
    threats.push({
      level: m.gap >= 0.25 || m.mine.units30 >= 10 ? "high" : "medium",
      title: `They undercut you on ${m.mine.title}`,
      detail: `${name} sells "${m.theirs.title}" for ${$(m.theirs.priceCents)}; you charge ${$(m.mine.priceCents)} (${pct(m.gap)} more).`,
      action: `${m.mine.title}: either justify the price (bundle a bonus item, show faster shipping, better photos and reviews) or test ${$(Math.round(m.theirs.priceCents * 1.03))} to ${$(m.mine.priceCents)}.`,
    });
  }
  for (const m of cheaper.slice(0, 3)) {
    edges.push({
      level: "medium",
      title: `You're cheaper on ${m.mine.title}`,
      detail: `You charge ${$(m.mine.priceCents)}; they charge ${$(m.theirs.priceCents)} for "${m.theirs.title}".`,
      action: `Test a higher price on ${m.mine.title}, around ${$(Math.round((m.mine.priceCents + m.theirs.priceCents) / 2))}. Same sales at a higher price is pure profit.`,
    });
  }

  // 2. Their best sellers you don't carry.
  const myTok = mine.map((p) => tokens(p.title));
  const ranked = theirs.filter((p) => p.bestsellerRank != null).sort((a, b) => a.bestsellerRank! - b.bestsellerRank!);
  const seenBase = new Set<string>();
  const distinct = ranked.filter((p) => {
    const k = [...tokens(p.title)].sort().join(" ");
    if (seenBase.has(k)) return false;
    seenBase.add(k);
    return true;
  });
  const bestsellers = distinct.slice(0, 12).map((p) => {
    const t = tokens(p.title);
    return { ...p, youSell: myTok.some((m) => isMatch(similarity(m, t))) };
  });
  const missing = bestsellers.filter((p) => !p.youSell).slice(0, 3);
  if (missing.length) {
    threats.push({
      level: "medium",
      title: `${missing.length} of their best sellers aren't in your store`,
      detail: missing.map((p) => `${baseTitle(p.title).trim()} (${$(p.priceCents)})`).join(", ") + ".",
      action: "Check these in the Ad Library. If the ads have been running 30+ days, test one as your next product.",
    });
  }

  // 3. Testing pace.
  const day = 86_400_000;
  const launches = theirs.filter((p) => p.publishedAt && now.getTime() - p.publishedAt.getTime() <= 30 * day).sort((a, b) => b.publishedAt!.getTime() - a.publishedAt!.getTime());
  if (launches.length >= 3) {
    threats.push({
      level: launches.length >= 8 ? "high" : "medium",
      title: `They added ${launches.length} new products in the last 30 days`,
      detail: "Constant testing means more chances to find a winner before you do.",
      action: "Aim to test 2–3 new products a month. Use the Scorecard in Products to drop the losers fast.",
    });
  }

  // 4. Sale pricing.
  const onSale = theirs.filter((p) => p.compareAtCents && p.compareAtCents > p.priceCents).length;
  const onSaleShare = theirs.length ? onSale / theirs.length : 0;
  if (onSaleShare >= 0.3) {
    threats.push({
      level: "low",
      title: `${pct(onSaleShare)} of their products show a "was" price`,
      detail: "Crossed-out prices make the deal feel bigger, and most shoppers compare.",
      action: "Add a compare-at price to your best sellers in Shopify (keep it honest: a price you've actually charged).",
    });
  }

  // 5. Store-level facts (only when the storefront could be read).
  const facts: FactRow[] = [];
  const row = (label: string, t: string, y: string, edge: FactRow["edge"]) => facts.push({ label, them: t, you: y, edge });
  const tMed = median(theirs.map((p) => p.priceCents));
  const yMed = median(mine.map((p) => p.priceCents));
  row("Products", String(theirs.length), String(mine.length), null);
  row("Typical price", tMed == null ? "—" : $(tMed), yMed == null ? "—" : $(yMed), null);
  row("New products, last 30 days", String(launches.length), "—", null);

  if (them) {
    const ship = (p: StoreProfile | null) => (p == null ? "Unknown" : p.freeShippingOverCents == null ? "None found" : p.freeShippingOverCents === 0 ? "Free on everything" : `Over ${$(p.freeShippingOverCents)}`);
    const tFs = them.freeShippingOverCents;
    const yFs = you?.freeShippingOverCents ?? null;
    row("Free shipping", ship(them), ship(you), tFs != null && (yFs == null || (you && tFs < yFs)) ? "them" : yFs != null && (tFs == null || yFs < tFs) ? "you" : null);
    if (tFs != null && you && (yFs == null || yFs > tFs)) {
      const target = tFs === 0 ? null : input.aovCents ? Math.max(tFs, Math.round((input.aovCents * 1.2) / 500) * 500) : tFs;
      threats.push({
        level: "high",
        title: tFs === 0 ? "They ship free on every order" : `They offer free shipping over ${$(tFs)}`,
        detail: yFs == null ? "Your store doesn't advertise free shipping. Surprise shipping costs are the #1 reason carts get abandoned." : `Yours starts at ${$(yFs)}.`,
        action: target
          ? `Offer free shipping over ${$(target)}${input.aovCents && target > tFs ? ` (about 20% above your average order of ${$(input.aovCents)}, so it also lifts order size)` : ""}, and put it in your announcement bar.`
          : "Build shipping into your prices and advertise free shipping in your announcement bar.",
      });
    }

    const rv = (p: StoreProfile | null) => (p == null ? "Unknown" : p.topReviewCount != null ? `${p.topReviewCount.toLocaleString("en-US")}${p.topRating ? ` · ${p.topRating.toFixed(1)}★` : ""}` : p.reviewApp ? `${p.reviewApp}, count hidden` : "None found");
    row("Reviews on top product", rv(them), rv(you), (them.topReviewCount ?? 0) > (you?.topReviewCount ?? 0) * 2 ? "them" : you && (you.topReviewCount ?? 0) > (them.topReviewCount ?? 0) * 2 ? "you" : null);
    if (them.reviewApp && you && !you.reviewApp) {
      threats.push({ level: "high", title: `They show customer reviews (${them.reviewApp}); you don't`, detail: "Shoppers trust other buyers more than any product description.", action: "Install a review app (Judge.me has a free plan), turn on the review-request email, and import any reviews you already have." });
    } else if (them.topReviewCount && you && (you.topReviewCount ?? 0) * 3 < them.topReviewCount && them.topReviewCount >= 30) {
      threats.push({ level: "medium", title: `Their top product has ${them.topReviewCount.toLocaleString("en-US")} reviews`, detail: `Yours has ${you.topReviewCount ?? 0}. Review count is social proof shoppers check first.`, action: "Send a review request 7–10 days after delivery, and offer a small discount on the next order for a photo review." });
    }

    const list = (xs: string[]) => (xs.length ? xs.join(", ") : "None found");
    row("Upsells", list(them.upsellApps), you ? list(you.upsellApps) : "Unknown", them.upsellApps.length && you && !you.upsellApps.length ? "them" : null);
    row("Bundles / quantity breaks", list(them.bundleApps), you ? list(you.bundleApps) : "Unknown", them.bundleApps.length && you && !you.bundleApps.length ? "them" : null);
    if (you && (them.upsellApps.length || them.bundleApps.length) && !you.upsellApps.length && !you.bundleApps.length) {
      threats.push({ level: "medium", title: "They push bigger orders with upsells or bundles", detail: `Seen on their store: ${[...them.bundleApps, ...them.upsellApps].join(", ")}.`, action: 'Add "Buy 2, save 10%" quantity breaks on your best seller and a one-click add-on in the cart.' });
    }
    row("Email / SMS", list(them.emailApps), you ? list(you.emailApps) : "Unknown", them.emailApps.length && you && !you.emailApps.length ? "them" : you?.emailApps.length && !them.emailApps.length ? "you" : null);
    if (them.emailApps.length && you && !you.emailApps.length) {
      threats.push({ level: "medium", title: "They collect emails to win back visitors", detail: `They use ${them.emailApps.join(", ")}.`, action: "Turn on Shopify's abandoned-checkout email (free) and add a 10%-off signup popup." });
    }
    row("Pay later", list(them.payLater), you ? list(you.payLater) : "Unknown", them.payLater.length && you && !you.payLater.length ? "them" : null);
    if (them.payLater.length && you && !you.payLater.length && (tMed ?? 0) >= 3000) {
      threats.push({ level: "low", title: "They let shoppers pay in installments", detail: `They offer ${them.payLater.join(", ")}.`, action: "Turn on Shop Pay Installments in Shopify Payments settings." });
    }
    row("Return window", them.returnDays ? `${them.returnDays} days` : "Not found", you?.returnDays ? `${you.returnDays} days` : you ? "Not found" : "Unknown", them.returnDays && you?.returnDays ? (them.returnDays > you.returnDays ? "them" : you.returnDays > them.returnDays ? "you" : null) : null);
    if (them.returnDays && you?.returnDays && them.returnDays > you.returnDays) {
      threats.push({ level: "low", title: `Their returns are longer (${them.returnDays} days vs your ${you.returnDays})`, detail: "A longer window lowers the risk of buying, and few people actually return.", action: `Match ${them.returnDays} days and say it on your product page.` });
    }
    if (you) {
      if (you.reviewApp && !them.reviewApp) edges.push({ level: "medium", title: "You show reviews; they don't", detail: "Put your best reviews high on the product page and in your ads." });
      if (you.freeShippingOverCents != null && them.freeShippingOverCents == null) edges.push({ level: "medium", title: "You offer free shipping; they don't seem to", detail: "Say it in your ads and announcement bar." });
      if (you.emailApps.length && !them.emailApps.length) edges.push({ level: "low", title: "You capture emails; they don't", detail: "Keep sending: past buyers are your cheapest sales." });
    }
  }

  if (matches.length && !pricier.length && !cheaper.length) edges.push({ level: "low", title: "Your prices match theirs", detail: `${matches.length} similar product${matches.length > 1 ? "s" : ""}, within 10–15% of their price.` });
  if (theirs.length >= 3 * Math.max(1, mine.length) && mine.length > 0) edges.push({ level: "low", title: "You're more focused", detail: `They list ${theirs.length} products. A tight store is easier to brand and advertise; don't copy their catalog size.` });

  const dropped = input.changes.filter((c) => c.kind === "removed").slice(0, 3);
  if (dropped.length) edges.push({ level: "low", title: `They dropped ${dropped.length} product${dropped.length > 1 ? "s" : ""} recently`, detail: `${dropped.map((d) => d.title).join(", ")}. Probably didn't sell: skip these.` });
  const raised = input.changes.filter((c) => c.kind === "price_up").slice(0, 2);
  if (raised.length) edges.push({ level: "low", title: "They raised prices", detail: `${raised.map((r) => `${r.title} (${r.detail})`).join("; ")}. You may have room to raise yours too.` });

  threats.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  edges.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  return { matches, threats, edges, facts, bestsellers, launches: launches.slice(0, 12), launchCount: launches.length, onSaleShare };
}
