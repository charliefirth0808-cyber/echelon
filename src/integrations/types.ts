// Contract every marketplace integration implements (Shopify and eBay first, in Phase 3).
// Adding a marketplace = one adapter + one registry entry; the rest of the app
// only ever talks to this interface.

export type PlatformId = "shopify" | "ebay" | "woocommerce" | "etsy" | "amazon" | "tiktok_shop";

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scopes: string[];
}

export interface ConnectedAccount {
  externalId: string; // e.g. "my-shop.myshopify.com" or an eBay user id
  name: string;
}

export interface NormalizedProduct {
  externalId: string;
  title: string;
  sku: string | null;
  price: number;
  currency: string;
  inventory: number | null;
  status: "active" | "draft" | "archived" | "out_of_stock";
  imageUrl: string | null;
  listingUrl: string | null;
}

export interface NormalizedOrder {
  externalId: string;
  number: string;
  placedAt: Date;
  currency: string;
  total: number;
  discounts: number;
  shipping: number;
  taxes: number;
  paymentStatus: "paid" | "pending" | "refunded" | "partially_refunded" | "voided";
  fulfillmentStatus: "unfulfilled" | "partial" | "fulfilled" | "cancelled";
  customer: { externalId: string | null; email: string | null; name: string | null };
  lines: { productExternalId: string | null; title: string; sku: string | null; quantity: number; price: number }[];
}

// What each platform's API actually lets us change. The UI reads this so it
// never offers an edit the platform can't do.
export interface Capabilities {
  multipleAccounts: boolean;
  editProducts: ("title" | "price" | "inventory" | "description")[];
  addTracking: boolean;
  cancelOrders: boolean;
  refunds: boolean;
  webhooks: boolean;
}

export interface IntegrationAdapter {
  id: PlatformId;
  capabilities: Capabilities;
  authorizeUrl(params: { state: string; redirectUri: string; shopHint?: string }): string;
  exchangeCode(params: { code: string; redirectUri: string; shopHint?: string }): Promise<{ tokens: TokenSet; account: ConnectedAccount }>;
  refreshTokens?(tokens: TokenSet): Promise<TokenSet>;
  fetchProducts(tokens: TokenSet, account: ConnectedAccount, cursor?: string): Promise<{ items: NormalizedProduct[]; nextCursor?: string }>;
  fetchOrders(tokens: TokenSet, account: ConnectedAccount, since: Date, cursor?: string): Promise<{ items: NormalizedOrder[]; nextCursor?: string }>;
  verifyWebhook?(rawBody: string, headers: Headers): boolean;
}
