import { env } from "@/lib/env";

// Blocks cross-site form posts to cookie-authenticated route handlers.
export function isSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    const o = new URL(origin);
    return o.origin === new URL(env().APP_URL).origin || o.host === host;
  } catch {
    return false;
  }
}
