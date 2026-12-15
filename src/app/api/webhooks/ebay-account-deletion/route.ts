import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { env } from "@/lib/env";

const ENDPOINT_PATH = "/api/webhooks/ebay-account-deletion";

// eBay checks the endpoint with a challenge: sha256(challengeCode + verificationToken + endpointUrl).
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("challenge_code");
  const token = env().EBAY_VERIFICATION_TOKEN;
  if (!code || !token) return new NextResponse("Not configured", { status: 400 });
  const endpoint = `${env().APP_URL}${ENDPOINT_PATH}`;
  const challengeResponse = createHash("sha256").update(code).update(token).update(endpoint).digest("hex");
  return NextResponse.json({ challengeResponse });
}

// When an eBay member closes their account, delete everything Echelon holds for it.
export async function POST(req: Request) {
  let body: { notification?: { data?: { username?: string; userId?: string } } } = {};
  try {
    body = await req.json();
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
