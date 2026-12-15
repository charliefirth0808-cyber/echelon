import { createHash, createPublicKey, verify } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getAppToken } from "@/integrations/ebay/auth";
import { ebayEnabled, env } from "@/lib/env";

const keyCache = new Map<string, string>();

function toPem(key: string) {
  const body = key.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, "").replace(/\s+/g, "");
  return `-----BEGIN PUBLIC KEY-----\n${body.match(/.{1,64}/g)!.join("\n")}\n-----END PUBLIC KEY-----\n`;
}

/** Checks eBay's X-EBAY-SIGNATURE so nobody else can trigger deletions. */
async function signatureValid(raw: string, header: string | null) {
  if (!header || !ebayEnabled()) return false;
  try {
    const sig = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { kid: string; signature: string };
    let pem = keyCache.get(sig.kid);
    if (!pem) {
      const res = await fetch(`https://api.ebay.com/commerce/notification/v1/public_key/${encodeURIComponent(sig.kid)}`, {
        headers: { Authorization: `Bearer ${await getAppToken()}` },
        cache: "no-store",
      });
      if (!res.ok) return false;
      pem = toPem(((await res.json()) as { key: string }).key);
      keyCache.set(sig.kid, pem);
    }
    return verify("sha1", Buffer.from(raw, "utf8"), createPublicKey(pem), Buffer.from(sig.signature, "base64"));
  } catch {
    return false;
  }
}

const ENDPOINT_PATH = "/api/webhooks/ebay-account-deletion";

// eBay checks the endpoint with a challenge: sha256(challengeCode + verificationToken + endpointUrl).
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("challenge_code");
  const token = env().EBAY_VERIFICATION_TOKEN?.trim();
  if (!code || !token) return new NextResponse("Not configured", { status: 400 });
  // Hash the exact address eBay called, so it matches what was typed into eBay.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(env().APP_URL).host;
  const endpoint = `https://${host}${ENDPOINT_PATH}`;
  const challengeResponse = createHash("sha256").update(code).update(token).update(endpoint).digest("hex");
  return NextResponse.json({ challengeResponse });
}

// When an eBay member closes their account, delete everything Echelon holds for it.
export async function POST(req: Request) {
  const raw = await req.text();
  // Until the eBay keys are set, signatures can't be checked; no eBay accounts can be connected
  // yet either, so acknowledge without acting.
  if (!ebayEnabled()) return new NextResponse(null, { status: 204 });
  if (!(await signatureValid(raw, req.headers.get("x-ebay-signature")))) return new NextResponse("Bad signature", { status: 412 });
  let body: { notification?: { data?: { username?: string; userId?: string } } } = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 204 });
  }
  const data = body.notification?.data;
  const ids = [data?.userId, data?.username].filter((v): v is string => Boolean(v));
  for (const id of ids) {
    await db.delete(schema.stores).where(and(eq(schema.stores.platform, "ebay"), eq(schema.stores.externalId, id)));
  }
  return new NextResponse(null, { status: 204 });
}
