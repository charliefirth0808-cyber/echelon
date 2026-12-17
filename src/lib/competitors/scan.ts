import "server-only";
import { ScanError, safeGet } from "./fetch";
import type { StoreProfile } from "./types";

export interface ScannedProduct {
  externalId: string;
  handle: string;
  title: string;
  productType: string | null;
  priceCents: number;
  compareAtCents: number | null;
  available: boolean;
  imageUrl: string | null;
  publishedAt: Date | null;
}

export interface Scan {
  host: string;
  profile: StoreProfile;
  products: ScannedProduct[];
  bestsellers: string[]; // handles, best first
}

const cents = (v: unknown) => {
  const n = Number.parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
export const textOf = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

// App fingerprints found in storefront HTML (script hosts, widget classes).
const REVIEW_APPS: [string, RegExp][] = [
  ["Judge.me", /judge\.me|jdgm-/i],
  ["Loox", /loox\.io|loox-rating/i],
  ["Okendo", /okendo/i],
  ["Yotpo", /yotpo/i],
  ["Stamped", /stamped\.io/i],
  ["Reviews.io", /reviews\.io|reviewsio/i],
  ["Junip", /junip/i],
  ["Air Reviews", /air-reviews|airreviews/i],
  ["Shopify Product Reviews", /spr-badge|productreviews\.shopifycdn/i],
];
const UPSELL_APPS: [string, RegExp][] = [
  ["Rebuy", /rebuyengine|rebuy-/i],
  ["ReConvert", /reconvert/i],
  ["Zipify", /zipify/i],
  ["Vitals", /vitals\.app|vitals-/i],
  ["UpCart", /upcart/i],
  ["AfterSell", /aftersell/i],
  ["Frequently bought together", /frequently[\s-]bought[\s-]together|fbt-/i],
  ["Selleasy", /selleasy/i],
];
const BUNDLE_APPS: [string, RegExp][] = [
  ["Kaching Bundles", /kaching/i],
  ["Fast Bundle", /fast-?bundle|fastbundle/i],
  ["Bundler", /bundler\.app|bundler-/i],
  ["Bold Bundles", /boldapps.*bundle/i],
  ["Quantity breaks", /quantity[\s-]breaks?|volume[\s-]discount/i],
];
const EMAIL_APPS: [string, RegExp][] = [
  ["Klaviyo", /klaviyo/i],
  ["Omnisend", /omnisend/i],
  ["Attentive", /attn\.tv|attentive/i],
  ["Postscript", /postscript/i],
  ["Privy", /privy\.com|widget\.privy/i],
  ["Shopify Email popup", /shopify-forms|shopify_email/i],
];
const PAY_LATER: [string, RegExp][] = [
  ["Shop Pay Installments", /shop[\s-]?pay[\s-]installments|shopify-installments/i],
  ["Klarna", /klarna/i],
  ["Afterpay", /afterpay/i],
  ["Affirm", /affirm/i],
];
const found = (html: string, list: [string, RegExp][]) => list.filter(([, re]) => re.test(html)).map(([n]) => n);

export function freeShipping(text: string): number | null {
  const t = text.toLowerCase();
  const m = t.match(/free (?:standard |us |worldwide )?(?:shipping|delivery)[^$£€.!]{0,40}?(?:over|above|orders? (?:over|above|of)|on orders (?:over|above)?|when you spend|\+)\s*[$£€]\s?(\d{1,4}(?:\.\d{2})?)/);
  if (m) return Math.round(Number.parseFloat(m[1]) * 100);
  const m2 = t.match(/(?:spend|orders? (?:over|above)) [$£€]\s?(\d{1,4}(?:\.\d{2})?)[^.!]{0,30}free (?:shipping|delivery)/);
  if (m2) return Math.round(Number.parseFloat(m2[1]) * 100);
  const m3 = t.match(/[$£€]\s?(\d{1,4}(?:\.\d{2})?) (?:more |away )?(?:to|for|from) (?:get |earn |unlock |qualify for )?free (?:shipping|delivery)/);
  if (m3 && !/more|away/.test(t.slice(m3.index ?? 0, (m3.index ?? 0) + m3[0].length))) return Math.round(Number.parseFloat(m3[1]) * 100);
  if (/free (?:[a-z]+ )?(?:shipping|delivery) (?:on all|on every|worldwide|for all|on everything|always)|free (?:[a-z]+ )?shipping\s*(?:\||·|-|$)/.test(t)) return 0;
  return null;
}

export function reviews(html: string): { count: number | null; rating: number | null } {
  let count: number | null = null;
  let rating: number | null = null;
  const take = (c: number, r?: number) => {
    if (c > 0 && c < 10_000_000 && (count == null || c > count)) {
      count = c;
      if (r && r > 0 && r <= 5) rating = r;
    }
  };
  for (const m of html.matchAll(/"reviewCount"\s*:\s*"?(\d+)"?[^}]{0,200}?"ratingValue"\s*:\s*"?([\d.]+)/g)) take(Number(m[1]), Number(m[2]));
  for (const m of html.matchAll(/"ratingValue"\s*:\s*"?([\d.]+)"?[^}]{0,200}?"reviewCount"\s*:\s*"?(\d+)/g)) take(Number(m[2]), Number(m[1]));
  for (const m of html.matchAll(/data-number-of-reviews=['"](\d+)['"][^>]*?data-average-rating=['"]([\d.]+)/g)) take(Number(m[1]), Number(m[2]));
  for (const m of html.matchAll(/data-average-rating=['"]([\d.]+)['"][^>]*?data-number-of-reviews=['"](\d+)/g)) take(Number(m[2]), Number(m[1]));
  for (const m of html.matchAll(/data-raters=['"](\d+)['"][^>]*?data-rating=['"]([\d.]+)/g)) take(Number(m[1]), Number(m[2]));
  for (const m of html.matchAll(/data-rating=['"]([\d.]+)['"][^>]*?data-raters=['"](\d+)/g)) take(Number(m[2]), Number(m[1]));
  return { count, rating };
}

export function returnDays(text: string): number | null {
  const days = [...text.toLowerCase().matchAll(/(\d{1,3})[\s-]*(?:calendar |business )?days?/g)].map((m) => Number(m[1])).filter((d) => d >= 7 && d <= 365);
  if (!days.length) return null;
  // Policies mention several numbers (processing times etc.); the return window is usually the largest common one.
  const windows = days.filter((d) => [14, 15, 21, 30, 45, 60, 90, 100, 120, 180, 365].includes(d));
  return windows.length ? Math.max(...windows) : null;
}

export interface RawProduct {
  id: number;
  title: string;
  handle: string;
  product_type?: string;
  published_at?: string;
  variants?: { price?: string; compare_at_price?: string | null; available?: boolean }[];
  images?: { src?: string }[];
}

export function toProducts(raw: RawProduct[]): ScannedProduct[] {
  return raw.map((r) => {
    const prices = (r.variants ?? []).map((v) => cents(v.price)).filter((x): x is number => x != null);
    const price = prices.length ? Math.min(...prices) : 0;
    const v0 = (r.variants ?? []).find((v) => cents(v.price) === price);
    const compare = cents(v0?.compare_at_price);
    const pub = r.published_at ? new Date(r.published_at) : null;
    return {
      externalId: String(r.id),
      handle: r.handle,
      title: r.title.slice(0, 300),
      productType: r.product_type?.trim() || null,
      priceCents: price,
      compareAtCents: compare && compare > price ? compare : null,
      available: (r.variants ?? []).some((v) => v.available !== false),
      imageUrl: r.images?.[0]?.src ?? null,
      publishedAt: pub && !Number.isNaN(pub.getTime()) ? pub : null,
    };
  });
}

async function getJson<T>(url: string): Promise<T | null> {
  const page = await safeGet(url);
  if (page.status !== 200) return null;
  try {
    return JSON.parse(page.body) as T;
  } catch {
    return null;
  }
}

/**
 * Reads a public Shopify storefront: products (products.json), best-seller order, and store-level facts
 * from the homepage, top product pages and refund policy. Throws ScanError with a member-friendly message.
 */
export async function scanStorefront(inputHost: string, opts: { products: boolean }): Promise<Scan> {
  const home = await safeGet(`https://${inputHost}/`).catch((e) => {
    if (e instanceof ScanError) throw e;
    throw new ScanError(`Couldn't open ${inputHost}. The site may be down or blocking checks.`);
  });
  const host = new URL(home.url).hostname;
  const base = `https://${host}`;
  const html = home.body;
  const passwordProtected = new URL(home.url).pathname.startsWith("/password") || /template-password|id=["']password["']/i.test(html);
  const looksShopify = /cdn\.shopify\.com|Shopify\.shop|shopify-section|myshopify\.com/i.test(html);

  const raw: RawProduct[] = [];
  if (opts.products && !passwordProtected) {
    for (let p = 1; p <= 4; p++) {
      const data = await getJson<{ products?: RawProduct[] }>(`${base}/products.json?limit=250&page=${p}`).catch(() => null);
      if (!data?.products) {
        if (p === 1 && !looksShopify) throw new ScanError("This doesn't look like a Shopify store, so its products can't be read. You can still track its ads below.");
        if (p === 1) throw new ScanError("This Shopify store hides its product list, so it can't be analyzed.");
        break;
      }
      raw.push(...data.products);
      if (data.products.length < 250) break;
    }
  } else if (!looksShopify && !passwordProtected) {
    throw new ScanError("This doesn't look like a Shopify store.");
  }

  const products = toProducts(raw);

  // Best sellers: Shopify's own "best-selling" sort on the all-products collection.
  let bestsellers: string[] = [];
  if (!passwordProtected) {
    let page: Awaited<ReturnType<typeof safeGet>> | null = null;
    for (const path of ["/collections/all?sort_by=best-selling", "/collections/best-sellers", "/collections/bestsellers", "/collections/best-selling"]) {
      page = await safeGet(`${base}${path}`).catch(() => null);
      if (page?.status === 200 && /\/products\//.test(page.body)) break;
      page = null;
    }
    if (page) {
      const seen = new Set<string>();
      for (const m of page.body.matchAll(/\/products\/([a-z0-9][a-z0-9-]*)/gi)) {
        const h = m[1].toLowerCase();
        if (!seen.has(h)) seen.add(h);
        if (seen.size >= 24) break;
      }
      const known = new Set(products.map((p) => p.handle));
      bestsellers = [...seen].filter((h) => !products.length || known.has(h));
    }
  }

  // Reviews: check the top 3 best sellers' product pages (or the first products).
  let topReviewCount: number | null = null;
  let topRating: number | null = null;
  let productHtml = "";
  for (const h of (bestsellers.length ? bestsellers : products.map((p) => p.handle)).slice(0, 3)) {
    const page = await safeGet(`${base}/products/${h}`).catch(() => null);
    if (page?.status !== 200) continue;
    productHtml += page.body.slice(0, 400_000);
    const r = reviews(page.body);
    if (r.count != null && (topReviewCount == null || r.count > topReviewCount)) {
      topReviewCount = r.count;
      topRating = r.rating;
    }
  }

  const policy = passwordProtected ? null : await safeGet(`${base}/policies/refund-policy`).catch(() => null);
  const shopName = html.match(/<meta property=["']og:site_name["'] content=["']([^"']{1,80})/i)?.[1] ?? html.match(/<title>([^<|–-]{1,80})/i)?.[1]?.trim() ?? null;
  const currency = html.match(/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})/)?.[1] ?? html.match(/"currency(?:Code)?"\s*:\s*"([A-Z]{3})"/)?.[1] ?? null;
  const all = html + productHtml;

  return {
    host,
    products,
    bestsellers,
    profile: {
      shopName: shopName ? shopName.replace(/&amp;/g, "&").replace(/&#39;/g, "'").trim() : null,
      currency,
      productCount: products.length,
      freeShippingOverCents: freeShipping(textOf(html)),
      reviewApp: found(all, REVIEW_APPS)[0] ?? null,
      topReviewCount,
      topRating,
      returnDays: policy?.status === 200 ? returnDays(textOf(policy.body)) : null,
      upsellApps: found(all, UPSELL_APPS),
      bundleApps: found(all, BUNDLE_APPS),
      emailApps: found(html, EMAIL_APPS),
      payLater: found(all, PAY_LATER),
      passwordProtected,
    },
  };
}
