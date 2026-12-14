# Values to paste into hosting (Vercel → Settings → Environment Variables)

Live Stripe prices (not secret):

| Variable | Value | Plan |
|---|---|---|
| `STRIPE_PRICE_ID` | `price_1Umg5a4KOK9WskkilA3n3Veh` | Echelon Dashboard, $10/mo |
| `STRIPE_PRICE_COURSE` | `price_1Umg3b4KOK9WskkiXXYhcorF` | Echelon Course, $20/mo |
| `STRIPE_PRICE_BUNDLE` | `price_1Umg344KOK9WskkiNDr6wsul` | Echelon All-Access, $25/mo |

Secrets you paste yourself (never in chat or code): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `ENCRYPTION_KEY`, `DATABASE_URL`, Discord client secret and bot token.

When testing in a Stripe sandbox, use the sandbox's own price IDs and test keys instead, then switch to the values above for launch.
