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

Phase 3–5 add: `products`, `orders`, `order_lines`, `customers` (+ `customer_links` for verified cross-platform matches), `expenses`, `product_costs`, `sync_runs`, `webhook_events`, each with `user_id` + `store_id`.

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

## Membership (Phase 6 design)
Stripe Checkout creates the $10/mo subscription → verified Stripe webhooks update `subscriptions` → a Discord bot adds or removes the Echelon Commerce role. Access checks read `subscriptions.status`. Losing access never deletes store data; users can still disconnect stores or delete their account.
