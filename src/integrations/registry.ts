import type { PlatformId } from "./types";

export type Availability = "phase3" | "later" | "needs_approval";

export interface PlatformInfo {
  id: PlatformId;
  name: string;
  letter: string;
  tint: string;
  availability: Availability;
  blurb: string;
}

// Display catalog for the Connected Stores page. Adapters register here in Phase 3.
export const PLATFORMS: PlatformInfo[] = [
  { id: "shopify", name: "Shopify", letter: "S", tint: "#34D399", availability: "phase3", blurb: "Connect with Shopify's own sign-in. Multiple stores supported." },
  { id: "ebay", name: "eBay", letter: "e", tint: "#93C5FD", availability: "phase3", blurb: "Connect with eBay's own sign-in. Multiple accounts supported." },
  { id: "woocommerce", name: "WooCommerce", letter: "W", tint: "#C4B5FD", availability: "later", blurb: "Connects through your WordPress site's WooCommerce approval screen." },
  { id: "etsy", name: "Etsy", letter: "E", tint: "#FDBA74", availability: "later", blurb: "Connects with Etsy's own sign-in once Echelon's Etsy app is approved." },
  { id: "amazon", name: "Amazon", letter: "a", tint: "#FCD34D", availability: "needs_approval", blurb: "Amazon must approve Echelon as a Selling Partner API developer first." },
  { id: "tiktok_shop", name: "TikTok Shop", letter: "T", tint: "#F9A8D4", availability: "needs_approval", blurb: "TikTok must approve Echelon as a TikTok Shop partner app first." },
];

export const platformById = (id: string) => PLATFORMS.find((p) => p.id === id);
