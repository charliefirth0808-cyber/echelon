import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { StoreProfile } from "../lib/competitors/types";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name"),
  discordId: text("discord_id").unique(),
  discordUsername: text("discord_username"),
  // IANA zone (e.g. America/New_York): "today" and daily charts use the user's own days.
  timezone: text("timezone").notNull().default("UTC"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// The session id is the SHA-256 of the cookie token, so a leaked database
// row cannot be replayed as a cookie.
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    userAgent: text("user_agent"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// One-time state values for OAuth redirects (Discord now, store platforms later).
export const oauthStates = pgTable("oauth_states", {
  state: text("state").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  meta: text("meta"),
  expiresAt: ts("expires_at").notNull(),
});

export const subscriptionStatus = pgEnum("subscription_status", [
  "inactive",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "incomplete",
]);

export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").unique(),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  // Which plan (Stripe price) the member is on; decides what they can access.
  priceId: text("price_id"),
  status: subscriptionStatus("status").notNull().default("inactive"),
  currentPeriodEnd: ts("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  // created time of the newest Stripe event applied; older events are ignored
  lastEventAt: ts("last_event_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// Stripe event ids already processed, so retried webhooks are applied once.
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: ts("received_at").notNull().defaultNow(),
});

// Course lessons. Videos are hosted elsewhere (e.g. Bunny Stream, Mux, Vercel Blob) and referenced by URL.
export const lessons = pgTable(
  "lessons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    module: text("module").notNull(),
    position: integer("position").notNull().default(0),
    title: text("title").notNull(),
    description: text("description"),
    videoUrl: text("video_url"),
    posterUrl: text("poster_url"),
    durationMin: integer("duration_min"),
    // Free previews can be watched by anyone signed in.
    isFreePreview: boolean("is_free_preview").notNull().default(false),
    published: boolean("published").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("lessons_order_idx").on(t.module, t.position)],
);

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    completedAt: ts("completed_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("lesson_progress_pk").on(t.userId, t.lessonId)],
);

// Free access given by an admin (giveaways, comps). Matched to members by email,
// so it can be given before the person signs up. No Stripe involved.
export const accessGrants = pgTable(
  "access_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(), // lowercase
    plan: text("plan").notNull(), // commerce | course | bundle
    startsAt: ts("starts_at").notNull().defaultNow(),
    endsAt: ts("ends_at"), // null = no end date
    note: text("note"),
    createdBy: text("created_by").notNull(),
    revokedAt: ts("revoked_at"),
    // set once the daily job has removed Discord roles after the grant ended
    expiryProcessedAt: ts("expiry_processed_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("access_grants_email_idx").on(t.email)],
);

export const platform = pgEnum("platform", [
  "shopify",
  "ebay",
  "woocommerce",
  "etsy",
  "amazon",
  "tiktok_shop",
]);

export const storeStatus = pgEnum("store_status", [
  "connected",
  "syncing",
  "needs_reauth",
  "error",
  "disconnected",
]);

export const stores = pgTable(
  "stores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: platform("platform").notNull(),
    // Platform's own id for the store: Shopify shop domain, eBay user id, etc.
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    status: storeStatus("status").notNull().default("connected"),
    // AES-256-GCM ciphertext (see src/lib/crypto.ts). Never sent to the browser.
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    tokenExpiresAt: ts("token_expires_at"),
    scopes: text("scopes"),
    lastSyncedAt: ts("last_synced_at"),
    lastError: text("last_error"),
    currency: text("currency").notNull().default("USD"),
    // Demo stores hold generated sample data and are always labeled as demo in the UI.
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("stores_user_idx").on(t.userId),
    uniqueIndex("stores_user_platform_ext_idx").on(
      t.userId,
      t.platform,
      t.externalId,
    ),
  ],
);

// ---- Synced commerce data (written by integrations; amounts in integer cents) ----

const owned = () => ({
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  storeId: uuid("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  externalId: text("external_id").notNull(),
});

export const customers = pgTable(
  "customers",
  {
    ...owned(),
    email: text("email"),
    name: text("name"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customers_store_ext_idx").on(t.storeId, t.externalId), index("customers_user_idx").on(t.userId)],
);

export const products = pgTable(
  "products",
  {
    ...owned(),
    title: text("title").notNull(),
    sku: text("sku"),
    priceCents: integer("price_cents").notNull(),
    // Unit cost: from the platform when it provides one, otherwise entered by the user (Phase 5).
    costCents: integer("cost_cents"),
    inventory: integer("inventory"),
    status: text("status").notNull().default("active"),
    imageUrl: text("image_url"),
    listingUrl: text("listing_url"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("products_store_ext_idx").on(t.storeId, t.externalId), index("products_user_idx").on(t.userId)],
);

export const orders = pgTable(
  "orders",
  {
    ...owned(),
    number: text("number").notNull(),
    placedAt: ts("placed_at").notNull(),
    currency: text("currency").notNull().default("USD"),
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    shippingCents: integer("shipping_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    refundedCents: integer("refunded_cents").notNull().default(0),
    // Platform + payment fees when the platform reports them.
    feesCents: integer("fees_cents"),
    paymentStatus: text("payment_status").notNull(),
    fulfillmentStatus: text("fulfillment_status").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("orders_store_ext_idx").on(t.storeId, t.externalId),
    index("orders_user_placed_idx").on(t.userId, t.placedAt),
  ],
);

export const orderLines = pgTable(
  "order_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    sku: text("sku"),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    // Cost at time of sale, so later cost edits don't rewrite history.
    unitCostCents: integer("unit_cost_cents"),
  },
  (t) => [index("order_lines_order_idx").on(t.orderId), index("order_lines_product_idx").on(t.productId)],
);

export const eventLevel = pgEnum("event_level", ["info", "warn", "error"]);

// Account and sync activity: feeds "Recent activity" and the error log.
export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storeId: uuid("store_id").references(() => stores.id, {
      onDelete: "set null",
    }),
    type: text("type").notNull(),
    message: text("message").notNull(),
    level: eventLevel("level").notNull().default("info"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("activity_user_created_idx").on(t.userId, t.createdAt)],
);

export type User = typeof users.$inferSelect;
export type Store = typeof stores.$inferSelect;

export const expenseCategory = pgEnum("expense_category", [
  "ad_spend",
  "apps_software",
  "shipping_supplies",
  "samples",
  "contractors",
  "transaction_fees",
  "other",
]);
export const expenseRepeat = pgEnum("expense_repeat", ["none", "monthly"]);

// Money the member spends that platforms don't report (ads, apps, supplies…). Entered by hand.
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Null = shared across all stores.
    storeId: uuid("store_id").references(() => stores.id, { onDelete: "cascade" }),
    category: expenseCategory("category").notNull(),
    // Where it went, e.g. "Meta Ads", "TikTok Ads", "Shopify apps".
    vendor: text("vendor"),
    note: text("note"),
    amountCents: integer("amount_cents").notNull(),
    // Calendar date in the member's time zone, YYYY-MM-DD. For monthly expenses, the first month.
    spentOn: text("spent_on").notNull(),
    repeat: expenseRepeat("repeat").notNull().default("none"),
    // Last month a monthly expense applies (YYYY-MM-DD), or null for ongoing.
    endsOn: text("ends_on"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("expenses_user_idx").on(t.userId, t.spentOn)],
);

// What each member wants Echelon's Discord bot to send them.
export const notificationSettings = pgTable("notification_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  lowStock: boolean("low_stock").notNull().default(true),
  refundSpike: boolean("refund_spike").notNull().default(true),
  storeIssues: boolean("store_issues").notNull().default(true),
  salesDrop: boolean("sales_drop").notNull().default(true),
  weeklyReport: boolean("weekly_report").notNull().default(true),
  // Milestone roles are opt-in: they reveal sales levels to the server.
  milestones: boolean("milestones").notNull().default(false),
  milestonesPublic: boolean("milestones_public").notNull().default(false),
  // Insights: a morning summary DM, and public posts when a monthly goal is hit.
  dailyBrief: boolean("daily_brief").notNull().default(false),
  goalsPublic: boolean("goals_public").notNull().default(false),
  // An ad that turned to Kill, or a day that ended at a loss.
  adAlerts: boolean("ad_alerts").notNull().default(true),
  // Paid orders still waiting to ship after 3 days.
  lateOrders: boolean("late_orders").notNull().default(true),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// Remembers alerts already sent so the same one isn't repeated.
export const alertsSent = pgTable(
  "alerts_sent",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    sentAt: ts("sent_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("alerts_sent_user_key").on(t.userId, t.key)],
);

export const milestonesAwarded = pgTable(
  "milestones_awarded",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    milestone: text("milestone").notNull(),
    awardedAt: ts("awarded_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("milestones_user_ms").on(t.userId, t.milestone)],
);

// Inner Circle is an add-on subscription that stacks on top of any plan, so it has its own row.
export const circleSubscriptions = pgTable("circle_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  priceId: text("price_id"),
  status: subscriptionStatus("status").notNull().default("inactive"),
  currentPeriodEnd: ts("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  lastEventAt: ts("last_event_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// Site-wide switches an admin can flip without a redeploy (e.g. "launched").
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---- Insights ----

// Per-product restock settings the member enters (supplier lead time, reorder size).
export const productPlans = pgTable("product_plans", {
  productId: uuid("product_id")
    .primaryKey()
    .references(() => products.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  leadTimeDays: integer("lead_time_days").notNull().default(12),
  coverDays: integer("cover_days").notNull().default(30),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const plannerSettings = pgTable("planner_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  cashOnHandCents: integer("cash_on_hand_cents").notNull().default(0),
  // Days between a sale and the money reaching the bank (eBay holds, Shopify payouts).
  payoutDelayDays: integer("payout_delay_days").notNull().default(3),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(), // YYYY-MM in the member's time zone
    metric: text("metric").notNull(), // profit | revenue | orders
    target: integer("target").notNull(), // cents, or a count for orders
    achievedAt: ts("achieved_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("goals_user_month_metric").on(t.userId, t.month, t.metric)],
);

export const competitors = pgTable(
  "competitors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    url: text("url"), // website or Ad Library page
    // Store analysis (Shopify storefronts only): host we scan, store-level facts, last scan result.
    domain: text("domain"),
    isShopify: boolean("is_shopify"),
    profile: jsonb("profile").$type<StoreProfile>(),
    lastScannedAt: ts("last_scanned_at"),
    scanError: text("scan_error"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("competitors_user_idx").on(t.userId)],
);

// Products seen on a competitor's public storefront. Rows are kept after they disappear (removedAt) so changes can be shown.
export const competitorProducts = pgTable(
  "competitor_products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    competitorId: uuid("competitor_id")
      .notNull()
      .references(() => competitors.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    handle: text("handle").notNull(),
    title: text("title").notNull(),
    productType: text("product_type"),
    priceCents: integer("price_cents").notNull(),
    compareAtCents: integer("compare_at_cents"),
    available: boolean("available").notNull().default(true),
    imageUrl: text("image_url"),
    publishedAt: ts("published_at"),
    bestsellerRank: integer("bestseller_rank"),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    removedAt: ts("removed_at"),
  },
  (t) => [uniqueIndex("competitor_products_ext_idx").on(t.competitorId, t.externalId), index("competitor_products_user_idx").on(t.userId)],
);

export const competitorChanges = pgTable(
  "competitor_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    competitorId: uuid("competitor_id")
      .notNull()
      .references(() => competitors.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // new | removed | price_up | price_down
    title: text("title").notNull(),
    detail: text("detail"),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [index("competitor_changes_comp_idx").on(t.competitorId, t.at)],
);

// The member's own storefront, scanned the same way so store-level facts can be compared.
export const storeProfiles = pgTable("store_profiles", {
  storeId: uuid("store_id")
    .primaryKey()
    .references(() => stores.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  profile: jsonb("profile").$type<StoreProfile>(),
  scanError: text("scan_error"),
  scannedAt: ts("scanned_at").notNull().defaultNow(),
});

export const competitorAds = pgTable(
  "competitor_ads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    competitorId: uuid("competitor_id").references(() => competitors.id, { onDelete: "cascade" }),
    url: text("url"),
    product: text("product"),
    format: text("format").notNull(), // ugc | demo | problem_solution | before_after | unboxing | testimonial | other
    hook: text("hook"),
    notes: text("notes"),
    startedOn: text("started_on").notNull(), // YYYY-MM-DD from the Ad Library "Started running on"
    stillRunning: boolean("still_running").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("competitor_ads_user_idx").on(t.userId)],
);

export const adScripts = pgTable(
  "ad_scripts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    adId: uuid("ad_id").references(() => competitorAds.id, { onDelete: "set null" }),
    productTitle: text("product_title").notNull(),
    body: text("body").notNull(), // markdown
    format: text("format").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("ad_scripts_user_idx").on(t.userId, t.createdAt)],
);

// ---- Ad tracker ----

// A Meta or TikTok ad account the member connected through that platform's own sign-in.
// Its ads and their daily numbers are pulled in by src/lib/ads/sync.ts.
export const adAccounts = pgTable(
  "ad_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(), // meta | tiktok
    externalId: text("external_id").notNull(), // Meta ad account id (no "act_") or TikTok advertiser id
    name: text("name").notNull(),
    currency: text("currency").notNull().default("USD"),
    // Off = connected but not pulled in. A sign-in that grants several accounts starts them off.
    enabled: boolean("enabled").notNull().default(true),
    // AES-256-GCM ciphertext (see src/lib/crypto.ts). Never sent to the browser.
    accessTokenEnc: text("access_token_enc").notNull(),
    tokenExpiresAt: ts("token_expires_at"),
    status: text("status").notNull().default("connected"), // connected | needs_reauth | error
    lastSyncedAt: ts("last_synced_at"),
    lastError: text("last_error"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ad_accounts_user_platform_ext_idx").on(t.userId, t.platform, t.externalId)],
);

// Ads the member runs. Numbers are typed in per day, or pulled from a connected ad account
// (adAccountId + externalId, the platform's own ad id).
export const ads = pgTable(
  "ads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The advertised product, if it's one of the member's listings. Its margin sets the break-even.
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    // The product's store, so the spend lands on that store in Finances. Null = shared.
    storeId: uuid("store_id").references(() => stores.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    platform: text("platform").notNull(), // meta | tiktok | google | pinterest | snapchat | other
    // Percent of each sales dollar left after product cost and fees. When set, it's used instead of the product's margin.
    marginPct: integer("margin_pct"),
    stoppedAt: ts("stopped_at"), // set when the member turns the ad off
    externalId: text("external_id"),
    // Set for ads pulled from a connected account. Disconnecting the account keeps the ad as a typed-in one.
    adAccountId: uuid("ad_account_id").references(() => adAccounts.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("ads_user_idx").on(t.userId), uniqueIndex("ads_account_ext_idx").on(t.adAccountId, t.externalId)],
);

// One row per ad per day. Entering the same day again replaces it.
export const adEntries = pgTable(
  "ad_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adId: uuid("ad_id")
      .notNull()
      .references(() => ads.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: text("day").notNull(), // calendar date in the member's time zone, YYYY-MM-DD
    spendCents: integer("spend_cents").notNull(),
    orders: integer("orders").notNull().default(0),
    revenueCents: integer("revenue_cents").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ad_entries_ad_day_idx").on(t.adId, t.day), index("ad_entries_user_day_idx").on(t.userId, t.day)],
);

// ---- Product research board ----

// Product ideas the member is weighing up, before they are listings in a store.
export const productIdeas = pgTable(
  "product_ideas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    supplierUrl: text("supplier_url"),
    competitorAdUrl: text("competitor_ad_url"),
    costCents: integer("cost_cents"), // what one unit costs delivered
    priceCents: integer("price_cents"), // what it would sell for
    notes: text("notes"),
    status: text("status").notNull().default("idea"), // idea | testing | winner | dropped
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("product_ideas_user_idx").on(t.userId)],
);
