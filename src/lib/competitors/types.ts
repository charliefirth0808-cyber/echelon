// Store-level facts read from a public Shopify storefront. Plain JSON: stored in jsonb.
export interface StoreProfile {
  shopName: string | null;
  currency: string | null;
  productCount: number;
  /** Free-shipping threshold in cents; 0 = free shipping on everything; null = none found. */
  freeShippingOverCents: number | null;
  reviewApp: string | null;
  /** Most reviews on any of the top best sellers we checked, with its average rating. */
  topReviewCount: number | null;
  topRating: number | null;
  returnDays: number | null;
  upsellApps: string[];
  bundleApps: string[];
  emailApps: string[];
  payLater: string[];
  passwordProtected: boolean;
}
