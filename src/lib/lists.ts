import "server-only";
import { RANGE_KEYS, resolveRange, type RangeKey } from "@/lib/dates";
import { parseStoreFilter, storeIdsFor, userStores } from "@/lib/analytics";

export const PAGE_SIZE = 50;

export function money(cents: number | null | undefined, currency = "USD") {
  if (cents === null || cents === undefined) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}

export function shortDate(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric" }).format(d);
}

export function dateTime(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
}

/** Range from ?range=, plus "all" for no date limit. */
export function listRange(key: string | undefined, tz: string, fallback: RangeKey | "all" = "30d") {
  const k = key === "all" || (RANGE_KEYS as readonly string[]).includes(key ?? "") ? (key as RangeKey | "all") : fallback;
  if (k === "all" || k === "custom") return { key: k === "custom" ? ("30d" as const) : ("all" as const), range: k === "all" ? null : resolveRange("30d", tz, new Date()) };
  return { key: k, range: resolveRange(k, tz, new Date()) };
}

export async function storeScope(userId: string, store: string | undefined) {
  const stores = await userStores(userId);
  const filter = parseStoreFilter(store);
  return { stores, ids: storeIdsFor(stores, filter) };
}

export const pageNum = (p: string | undefined) => Math.max(1, Math.min(10_000, Number.parseInt(p ?? "1", 10) || 1));

export const STATUS_TONE: Record<string, string> = {
  paid: "bg-brand/14 text-brand-soft",
  fulfilled: "bg-brand/14 text-brand-soft",
  partially_fulfilled: "bg-sky-400/12 text-sky-300",
  unfulfilled: "bg-white/8 text-muted",
  pending: "bg-warn/12 text-warn",
  authorized: "bg-warn/12 text-warn",
  partially_paid: "bg-warn/12 text-warn",
  partially_refunded: "bg-warn/12 text-warn",
  refunded: "bg-danger/12 text-danger",
  voided: "bg-danger/12 text-danger",
  cancelled: "bg-danger/12 text-danger",
};

export const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export const FIN_RANGES = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
];
export function finRange(key: string | undefined, tz: string) {
  const k = (FIN_RANGES.some((r) => r.value === key) ? key : "30d") as RangeKey;
  return resolveRange(k, tz, new Date());
}
