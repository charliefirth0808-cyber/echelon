# Echelon

The Echelon member app: the course and the multi-store dashboard, sold as Echelon Course ($20/mo), Echelon Dashboard ($10/mo) and All-Access ($25/mo).

## Status

| Phase | Scope | Status |
|---|---|---|
| 1 | Branding, layout, navigation, auth, database, accounts | **Done** |
| 2 | Dashboard analytics, charts, date filters, store comparison | **Done** |
| 3 | Shopify + eBay OAuth, sync, webhooks | Next — needs developer accounts |
| 4 | Orders, products, customers, inventory | |
| 5 | Finances, expenses, profit, reports/exports | |
| 6 | Stripe $10/mo, Discord linking + role sync, access rules | **Billing built** — Discord bot keys still needed |
| 7 | Testing and polish | |

### What works now
- Sign up, log in, log out (Argon2id passwords, database-backed sessions, login rate limiting)
- Branded app shell: collapsible sidebar, phone menu, every section from the spec
- Dashboard computed from the database: revenue, orders, estimated profit, AOV, customers, products, refunds, each compared with the previous period
- Date ranges in the user's own time zone: Today, Yesterday, 7/30/90 days, This month, Last month, Custom
- Filters by all stores, one store or one platform; hourly / daily / weekly / monthly chart with previous-period overlay
- Store performance comparison, best sellers, recent activity, and insights generated only from real data
- Demo mode: one click loads 3 sample stores (about 5,000 orders over 13 months), always labeled "Demo", removable anytime
- Connected Stores page reading real store records; platform catalog
- Settings: edit name, link/unlink Discord (works once keys are added), delete account (removes all data)
- Encrypted-token storage ready for store connections (AES-256-GCM)
- `/api/health` database health check
- Ad Tracker (`/keep-or-kill`): each ad gets a keep / watch / kill verdict against the product's break-even ROAS, and its spend counts as ad spend in Finances. Numbers are typed in, or pulled from a connected Meta or TikTok ad account (once that platform's app keys are set, see below)
- Profit Calculator (`/calculator`), Late to Ship (`/fulfillment`: paid orders still unshipped after N days) and Product Research (`/research`: a board of product ideas)
- Discord alerts for an ad that drops to Kill, a day that ends at a loss, and paid orders waiting 3+ days to ship

- Membership billing through Stripe: $10/month Checkout, Manage billing (Stripe Customer portal: cancel, change card, invoices), billing history, renewal/cancel dates
- Access rules: paid pages need an active subscription; a failed payment gives a grace period with a warning banner while Stripe retries; Settings, Connected Stores, Subscription and Help always stay open so members can disconnect stores or delete their account
- Signed, de-duplicated, order-safe Stripe webhook that keeps the subscription status in sync and grants/removes the Discord role (once the bot is configured)

Sections built in later phases say so on screen instead of showing made-up data.

## Run it locally

Requires Node 20+ and Postgres 14+.

```bash
npm install
cp .env.example .env.local      # then fill in DATABASE_URL and ENCRYPTION_KEY
openssl rand -base64 32         # paste the output as ENCRYPTION_KEY
npm run db:migrate              # creates the tables
npm run dev                     # http://localhost:3000
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
Analytics cross-check against raw SQL: `npx tsx --conditions=react-server --env-file=.env.local scripts/check-analytics.ts`.

## What you need to provide (and when)

| Account | Needed for | Where | Then give me |
|---|---|---|---|
| Shopify Partner | Phase 3 | partners.shopify.com | Client ID + secret of a new app |
| eBay Developers Program | Phase 3 | developer.ebay.com | App ID, Cert ID, RuName (sandbox first) |
| Discord application + bot | Phase 6 (linking works earlier) | discord.com/developers/applications | Client ID, client secret, bot token, server ID, role ID |
| Stripe | Phase 6 | stripe.com | Secret key, webhook secret, price ID for $10/mo |
| Hosting + Postgres | Before launch | e.g. Vercel + Neon/Supabase | Deploy access, or I give you step-by-step |
| Domain | Before launch | any registrar | The domain name |

| Meta for Developers app | Connect Meta in the Ad Tracker | developers.facebook.com | App ID + app secret as `META_APP_ID`, `META_APP_SECRET`. Add the Marketing API, register `{APP_URL}/api/integrations/marketing/meta/callback` as a redirect URL, and pass App Review for `ads_read` before other members can connect |
| TikTok API for Business app | Connect TikTok in the Ad Tracker | business-api.tiktok.com | App ID + secret as `TIKTOK_APP_ID`, `TIKTOK_APP_SECRET`. Ask for the Reporting and Ads Management read scopes, and register `{APP_URL}/api/integrations/marketing/tiktok/callback` as the advertiser redirect URL |

Amazon (SP-API) and TikTok Shop need developer approval from those companies. Apply early; approval can take weeks.

## Plans

| Plan | Price | Unlocks | Env var with its Stripe price ID |
|---|---|---|---|
| Echelon Dashboard | $10/mo | Dashboard | `STRIPE_PRICE_ID` |
| Echelon Course | $20/mo | Course | `STRIPE_PRICE_COURSE` |
| Echelon All-Access | $25/mo | Both | `STRIPE_PRICE_BUNDLE` |

The website's Buy buttons link to `/join?plan=commerce|course|bundle`, which signs the visitor up (or in) and sends them to Stripe Checkout. Each member has one subscription; switching plans happens in Manage billing (turn on "switch plans" in Stripe's Customer portal and add all three products). Course lessons are managed at `/admin/lessons` by the emails in `ADMIN_EMAILS`; videos are linked by URL from any video host (Bunny Stream, Cloudflare R2, Vercel Blob…).

## Stripe setup

1. Product: **Echelon Commerce**, recurring **$10/month**. Put its price ID in `STRIPE_PRICE_ID`.
2. Keys: `STRIPE_SECRET_KEY` (starts `sk_`) in your hosting settings, never in code or chat.
3. Webhook: Developers → Webhooks → Add endpoint `{APP_URL}/api/webhooks/stripe`, events `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`. Put its signing secret (`whsec_…`) in `STRIPE_WEBHOOK_SECRET`.
4. Settings → Billing → Customer portal: allow cancelling (at period end) and updating payment methods.

Until the Stripe keys are set, billing is off and nothing is locked (handy for local development).

See `docs/ARCHITECTURE.md` for the database and backend design.
