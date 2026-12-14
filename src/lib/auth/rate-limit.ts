// Fixed-window limiter kept in process memory. Fine for one server; swap for
// Redis/Upstash when running more than one instance (see docs/ARCHITECTURE.md).
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) return { ok: false, retryAfterMs: entry.resetAt - now };
  return { ok: true, retryAfterMs: 0 };
}

export function resetRateLimit(key: string) {
  hits.delete(key);
}
