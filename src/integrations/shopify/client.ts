import { getAccessToken, ReauthRequired, SHOPIFY_API_VERSION } from "./auth";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ShopifyError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
  extensions?: { cost?: { requestedQueryCost: number; throttleStatus: { currentlyAvailable: number; restoreRate: number } } };
}

/** Runs one Admin GraphQL request for a store, with token refresh and throttle-aware retries. */
export async function shopifyGql<T>(storeId: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  let refreshed = false;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { shop, token } = await getAccessToken(storeId, false);
    const res = await fetch(`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        await getAccessToken(storeId, true);
        continue;
      }
      if (res.status === 403 && !/non-expiring/i.test(text)) throw new ShopifyError("Echelon is missing a Shopify permission it needs", "FORBIDDEN");
      throw new ReauthRequired("Shopify asked to reconnect this store");
    }
    if (res.status === 429 || res.status >= 500) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    if (!res.ok) throw new ShopifyError(`Shopify returned ${res.status}`);
    const body = (await res.json()) as GqlResponse<T>;
    if (body.errors?.length) {
      if (body.errors.some((e) => e.extensions?.code === "THROTTLED")) {
        const t = body.extensions?.cost?.throttleStatus;
        const need = body.extensions?.cost?.requestedQueryCost ?? 100;
        const wait = t ? Math.max(1, (need - t.currentlyAvailable) / t.restoreRate) : 2;
        await sleep(Math.min(wait, 10) * 1000);
        continue;
      }
      const code = body.errors[0].extensions?.code;
      throw new ShopifyError(body.errors.map((e) => e.message).join("; "), code);
    }
    // Be polite with the leaky bucket on big syncs.
    const t = body.extensions?.cost?.throttleStatus;
    if (t && t.currentlyAvailable < 200) await sleep(1000);
    return body.data as T;
  }
  throw new ShopifyError("Shopify is busy right now. Try again in a minute.");
}

/** Shopify money string ("12.30") to integer cents. */
export const cents = (amount: string | null | undefined) => (amount ? Math.round(Number.parseFloat(amount) * 100) : 0);
