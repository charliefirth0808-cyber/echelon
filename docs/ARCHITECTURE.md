# Architecture

## Stack
- **Next.js 15 (App Router)**, TypeScript, Tailwind CSS 4: one app for UI, server actions and API routes.
- **Postgres** via **Drizzle ORM** (`src/db/schema.ts`, migrations in `drizzle/`).
- **Argon2id** password hashing (`@node-rs/argon2`), **Zod** validation everywhere input enters.
- Planned: Stripe (billing), Discord API (linking + roles), a job queue for background sync (Phase 3).

## Folder layout
```
src/
  app/(auth)/        login, signup, auth server actions
  app/(app)/         signed-in pages; layout.tsx enforces login
  app/api/           Discord OAuth routes, health check (later: OAuth + webhooks per platform)
  components/        shell, sidebar, forms, shared UI
  db/                schema + connection pool
  integrations/      platform adapter contract (types.ts) and catalog (registry.ts)
  lib/               env validation, crypto, sessions, rate limiting, activity log
drizzle/             SQL migrations
scripts/migrate.ts   applies migrations
```

## Database (Phase 1)
| Table | Purpose | Key points |
|---|---|---|
| `users` | Accounts | Unique lowercase email, Argon2id hash, optional unique `discord_id` |
| `sessions` | Logins | Primary key is SHA-256 of the cookie token, so a DB leak can't be replayed. 30 days, sliding renewal |
| `oauth_states` | OAuth CSRF protection | Single-use, user-bound, 10-minute expiry |
| `subscriptions` | Stripe mirror | One per user; status enum mirrors Stripe |
| `stores` | Connected stores | Unique per user + platform + external id (multiple stores per platform). Tokens AES-256-GCM encrypted |
| `activity_events` | Activity feed + error log | Account, sync and error events per user |

Every user-owned table has `user_id` with `ON DELETE CASCADE`: deleting an account deletes everything. Every query filters by the signed-in user's id (user-level isolation).

Phase 2 added the synced commerce tables (amounts in integer cents; every row has `user_id` and `store_id`, unique per store + platform id so re-syncs upsert instead of duplicating):

| Table | Purpose |
|---|---|
| `customers` | Buyers per store (email, name) |
| `products` | Listings: price, unit cost (nullable), inventory, status |
| `orders` | Placed time, subtotal, discount, shipping, tax, total, refunded, platform fees, payment and fulfillment status |
| `order_lines` | Items per order, with unit cost at time of sale so later cost edits don't rewrite history |

`users.timezone` drives what "today" means. `stores.is_demo` marks generated sample stores.

Still to come: `customer_links` (verified cross-platform matches), `expenses`, `sync_runs`, `webhook_events`.

## Metric definitions (shown in the UI)
- **Revenue** = subtotal − discounts + shipping charged, excluding tax and cancelled orders.
- **Refunds** = amounts refunded on those orders.
- **Estimated profit** = revenue − refunds − product costs − platform/payment fees. Ad spend and other expenses join in Phase 5. When some items have no cost, the card says what share is covered.
- **Previous period** = the same length immediately before (This month compares with the same days of last month; Last month with the month before).
- **Conversion rate** needs store visit data, which comes from Shopify's analytics in Phase 3; until then it shows "—".
- Totals assume one currency (USD). Multi-currency conversion is planned with Phase 3, when stores report their currency.

Analytics live in `src/lib/analytics.ts` (SQL with a lateral join per order); date logic, including DST, in `src/lib/dates.ts` (unit-tested). On demo data, a dashboard load runs in under 25 ms.

## Ad Tracker
Tables `ads` (one per ad: name, platform, optional product, optional typed margin, `stopped_at`) and `ad_entries` (one row per ad per day: spend, orders, sales; entering a day again replaces it). Numbers are typed in, or pulled from a connected ad account.

### Connected ad accounts
`ad_accounts` holds each Meta or TikTok ad account a member connected (token AES-256-GCM encrypted, like store tokens). `src/lib/ads/connect.ts` does the OAuth exchange and the pull; `src/lib/ads/platforms.ts` turns each platform's report into one row per ad per day (unit-tested).

- **Connect:** `POST /api/integrations/marketing/{meta|tiktok}/start` → the platform's approval page → `GET .../callback`. Read-only: Meta's `ads_read` scope; TikTok's reporting scopes. A platform's button is off until its app keys are set. A sign-in that grants one account starts pulling at once; several start switched off so the member picks.
- **Pull:** `syncAdAccount` reads the last 28 days per ad per day (recent days change as late purchases are credited), upserts `ads` by `(ad_account_id, external_id)` and `ad_entries` by `(ad_id, day)`, and sets `stopped_at` from the platform's on/off status. Runs after connecting, on "Sync now", and daily at the start of `/api/cron/sync-stores` (Vercel's free plan allows one scheduled run a day). Failures are stored on the account (`error`, or `needs_reauth` when the token expired or was revoked), never thrown.
- **Meta:** spend and purchases are read in two Insights calls and joined on ad + day, because Meta has returned zero spend on daily ad rows when action fields were requested in the same call. One purchase is listed under several action types; exactly one is read (`omni_purchase`, else `purchase`, else the pixel purchase). Tokens last about 60 days, then the member connects again.
- **TikTok:** `report/integrated/get` at `AUCTION_AD` level by `stat_time_day` (30 days at most per call); purchases are `complete_payment`, purchase value is `total_complete_payment_rate`. Not yet run against a live TikTok or Meta account: the first real connection should be checked against the platform's own ads manager.
- Synced ads can't take typed numbers. Disconnecting an account keeps its ads as typed-in ads. Amounts are stored as reported; an account in another currency is flagged, not converted.
- The routes say `marketing`, not `ads`, for the same ad-blocker reason as `/keep-or-kill`.

- **Break-even ROAS** = 1 ÷ margin. The margin is the one typed on the ad, else the linked product's real 30-day margin from the Product Scorecard (after cost, fees and refunds), else its price minus its cost.
- **Verdict** (`src/lib/ads/verdict.ts`, unit-tested): Keep = ROAS at least 20% above break-even on 3+ orders. Kill = below break-even after spending twice what one sale earns before ads (or that much with no sales). Otherwise Watch. No margin = "Add margin".
- Logged spend is merged into `expensesBetween` as `ad_spend` (marked `source: "ads"`), so Finances, Profit Tracking, Goals and reports all count it in net profit. It must not also be entered as an expense.
- The route is `/keep-or-kill`, not `/ads`, because ad blockers block addresses that look like ads.

## Combined pages
Four sidebar items are one page with tabs (`PAGE_TABS` in `src/components/nav-config.ts`); each tab keeps its own route, and `PageHeader`'s `tab` prop draws the tab bar. Orders = `/orders` + `/fulfillment` (Late to ship). Products = `/products` + `/scorecard` (the products table also shows each product's verdict). Stock = `/restock` + `/inventory`. Profit = `/finances` (Summary & expenses) + `/profit` (By store & product). Older names for these in this document (Finances, Profit Tracking, Product Scorecard, Late to Ship) mean those tabs. `/stores/add` redirects to the "Add a store" list on `/stores`.

## Profit Calculator, Late to Ship, Product Research
- **Profit Calculator** (`/calculator`): runs in the browser from `src/lib/profit-calc.ts` (unit-tested); saves nothing. `?price=&cost=` prefill it.
- **Late to Ship** (`/fulfillment`, `src/lib/fulfillment.ts`): orders with payment `paid` or `partially_refunded` and fulfillment `unfulfilled` or `partially_fulfilled`, placed N or more days ago (default 3).
- **Product Research** (`/research`): `product_ideas` rows with cost, price, supplier and competitor links, notes and a status (idea, testing, winner, dropped). Links are stored only when they are http(s).
- **Alerts** (`src/lib/notify.ts`, daily Discord DM): `ad_alerts` covers an ad at Kill over the last 7 days and a day that ended with negative net profit; `late_orders` covers paid orders waiting 3+ days.

## Demo mode
`src/lib/demo.ts` creates 3 stores flagged `is_demo` with deterministic sample data. The dashboard shows a "Demo data" banner whenever one exists; removing it deletes only those stores (and, by cascade, their data). Loading and removing go through a same-origin-checked POST (`/api/demo`).

## Security
- Passwords: Argon2id (19 MiB, t=2). Unknown emails still run a hash, so response time doesn't reveal which emails exist.
- Sessions: 256-bit random token in an `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookie; only its hash is stored.
- Login limited to 8 tries per 15 min per IP + email; sign-up to 10 per hour per IP. In-memory; move to Redis when running more than one server.
- Store tokens: AES-256-GCM with `ENCRYPTION_KEY` (env only). Pages select display columns only, so tokens never reach the browser.
- OAuth: state values are random, single-use, user-bound and expire in 10 minutes.
- Headers: HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy.
- Env vars validated at startup (`src/lib/env.ts`); secrets live only in `.env.local` / host settings.

## Integrations (Phase 3 design)
Each platform implements `IntegrationAdapter` (`src/integrations/types.ts`): authorize URL, code exchange, token refresh, paged product/order fetch into normalized shapes, webhook verification, and a `capabilities` object. The UI reads `capabilities` so it never offers an edit a platform can't do.

Sync plan: a webhook arrives (verified by HMAC) → enqueue job; plus scheduled incremental pulls per store. Workers back off on rate limits (429 / `Retry-After`), refresh expired tokens, mark a store `needs_reauth` when refresh fails, and log every failure to `activity_events`.

## Membership and billing
- **Checkout:** `/api/billing/checkout` creates (once) a Stripe customer tagged with the user id, then a subscription Checkout Session for `STRIPE_PRICE_ID`. Already-active members are sent to manage billing instead, so nobody pays twice.
- **Manage billing:** `/api/billing/portal` opens Stripe's Customer portal (cancel, change card, invoices).
- **Webhook:** `/api/webhooks/stripe` verifies the Stripe signature on the raw body, records each event id in `stripe_events` (retries are applied once), ignores snapshots older than the last one applied (`subscriptions.last_event_at`), and never lets an old canceled subscription override a newer active one. On failure it forgets the event id and returns 500 so Stripe retries.
- **Access rules** (`src/lib/billing/access.ts`): `active`, `trialing` and `past_due` (grace while Stripe retries, with a banner) can use paid pages. Paid pages live in the `(paid)` route group, whose layout enforces this. Settings, Connected Stores, Subscription and Help are always open. Losing access never deletes data.
- **Discord role:** when access turns on or off, `src/lib/discord-role.ts` adds or removes `DISCORD_ROLE_ID` for the member's linked Discord account via the bot, and logs the result.
- Stripe API version: the one pinned by the installed `stripe` package (period end is read from subscription items, with a fallback for older versions).

Verified with signed test webhooks: activation, duplicate event, stale event, failed payment (banner), cancel at period end, cancellation (locked), bad signature (400).

Note: the dashboard has no route-level `loading.tsx`. In Next.js 15.5 it made some filter changes silently not apply; the filter bar shows its own pending state instead.
