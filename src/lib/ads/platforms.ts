// Turns what Meta and TikTok report into one row per ad per day.
// No database or server imports here, so the parsing is unit-tested (platforms.test.ts).

export type AdPlatform = "meta" | "tiktok";

export const SYNC_PLATFORMS: { id: AdPlatform; name: string; manager: string }[] = [
  { id: "meta", name: "Meta", manager: "Meta Ads Manager (Facebook & Instagram)" },
  { id: "tiktok", name: "TikTok", manager: "TikTok Ads Manager" },
];
export const isAdPlatform = (v: string): v is AdPlatform => v === "meta" || v === "tiktok";

export interface DayRow {
  externalId: string; // the platform's own ad id
  name: string;
  day: string; // YYYY-MM-DD in the ad account's time zone
  spendCents: number;
  orders: number;
  revenueCents: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}/;
const cents = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};
const count = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

interface MetaAction {
  action_type?: string;
  value?: string;
}
export interface MetaInsight {
  ad_id?: string;
  ad_name?: string;
  date_start?: string;
  spend?: string;
  actions?: MetaAction[];
  action_values?: MetaAction[];
}

// Meta lists one purchase under several names at once. Read exactly one of them, so it's never counted twice.
const PURCHASE_TYPES = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
function purchase(list: MetaAction[] | undefined) {
  for (const t of PURCHASE_TYPES) {
    const hit = list?.find((a) => a.action_type === t);
    if (hit) return hit.value;
  }
  return 0;
}

/** Spend rows and purchase rows come from two separate Insights calls and are joined on ad + day. */
export function metaDayRows(spend: MetaInsight[], actions: MetaInsight[]): DayRow[] {
  const key = (r: MetaInsight) => `${r.ad_id}|${r.date_start}`;
  const act = new Map(actions.map((r) => [key(r), r]));
  const out: DayRow[] = [];
  for (const r of spend) {
    if (!r.ad_id || !r.date_start || !DAY.test(r.date_start)) continue;
    const a = act.get(key(r));
    out.push({
      externalId: String(r.ad_id),
      name: r.ad_name ?? "",
      day: r.date_start.slice(0, 10),
      spendCents: cents(r.spend),
      orders: count(purchase(a?.actions)),
      revenueCents: cents(purchase(a?.action_values)),
    });
  }
  return out;
}

export interface TikTokReportRow {
  dimensions?: { ad_id?: string | number; stat_time_day?: string };
  metrics?: { ad_name?: string; spend?: string; complete_payment?: string; total_complete_payment_rate?: string };
}

/** TikTok lists every ad for every day, so days with no spend and no purchases are dropped. */
export function tiktokDayRows(list: TikTokReportRow[]): DayRow[] {
  const out: DayRow[] = [];
  for (const r of list) {
    const id = r.dimensions?.ad_id;
    const day = r.dimensions?.stat_time_day;
    if (!id || !day || !DAY.test(day)) continue;
    const row = {
      externalId: String(id),
      name: r.metrics?.ad_name ?? "",
      day: day.slice(0, 10),
      spendCents: cents(r.metrics?.spend),
      orders: count(r.metrics?.complete_payment),
      // Despite the name, this is the purchase value in the account's currency.
      revenueCents: cents(r.metrics?.total_complete_payment_rate),
    };
    if (row.spendCents > 0 || row.orders > 0) out.push(row);
  }
  return out;
}
