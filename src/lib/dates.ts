// Timezone-aware date ranges. All range ends are exclusive.

export const RANGE_KEYS = ["today", "yesterday", "7d", "30d", "90d", "this_month", "last_month", "custom"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export type Granularity = "hour" | "day" | "week" | "month";

export const RANGE_LABELS: Record<RangeKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  this_month: "This month",
  last_month: "Last month",
  custom: "Custom",
};

export interface YMD {
  y: number;
  m: number; // 1-12
  d: number;
}

export interface DateRange {
  key: RangeKey;
  label: string;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  startLocal: YMD;
  prevStartLocal: YMD;
  days: number;
}

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Milliseconds the zone is ahead of UTC at `date`.
export function tzOffset(date: Date, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function localYMD(date: Date, tz: string): YMD {
  const shifted = new Date(date.getTime() + tzOffset(date, tz));
  return { y: shifted.getUTCFullYear(), m: shifted.getUTCMonth() + 1, d: shifted.getUTCDate() };
}

// The UTC instant of local midnight on the given local date.
export function zonedMidnight({ y, m, d }: YMD, tz: string) {
  const guess = Date.UTC(y, m - 1, d);
  let result = guess - tzOffset(new Date(guess), tz);
  const second = tzOffset(new Date(result), tz);
  result = guess - second; // corrects across a DST change
  return new Date(result);
}

export function addDays({ y, m, d }: YMD, n: number): YMD {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const diffDays = (a: YMD, b: YMD) => Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);

export function parseYMD(s: string | undefined | null): YMD | null {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const v = { y: +m[1], m: +m[2], d: +m[3] };
  if (v.m < 1 || v.m > 12 || v.d < 1 || v.d > daysInMonth(v.y, v.m)) return null;
  return v;
}

export const formatYMD = ({ y, m, d }: YMD) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export const MAX_CUSTOM_DAYS = 730;

export function resolveRange(
  key: RangeKey,
  tz: string,
  now: Date = new Date(),
  custom?: { from?: string | null; to?: string | null },
): DateRange {
  const today = localYMD(now, tz);
  let startL: YMD;
  let endL: YMD; // exclusive
  let prevStartL: YMD;
  let prevEndL: YMD;

  const rolling = (n: number) => {
    startL = addDays(today, -(n - 1));
    endL = addDays(today, 1);
  };

  switch (key) {
    case "today":
      rolling(1);
      break;
    case "yesterday":
      startL = addDays(today, -1);
      endL = today;
      break;
    case "7d":
      rolling(7);
      break;
    case "30d":
      rolling(30);
      break;
    case "90d":
      rolling(90);
      break;
    case "this_month": {
      startL = { y: today.y, m: today.m, d: 1 };
      endL = addDays(today, 1);
      const pm = today.m === 1 ? { y: today.y - 1, m: 12 } : { y: today.y, m: today.m - 1 };
      prevStartL = { ...pm, d: 1 };
      // Same number of elapsed days, capped to the previous month's length.
      prevEndL = addDays(prevStartL, Math.min(today.d, daysInMonth(pm.y, pm.m)));
      break;
    }
    case "last_month": {
      const lm = today.m === 1 ? { y: today.y - 1, m: 12 } : { y: today.y, m: today.m - 1 };
      startL = { ...lm, d: 1 };
      endL = { y: today.y, m: today.m, d: 1 };
      const pm = lm.m === 1 ? { y: lm.y - 1, m: 12 } : { y: lm.y, m: lm.m - 1 };
      prevStartL = { ...pm, d: 1 };
      prevEndL = startL;
      break;
    }
    case "custom": {
      const from = parseYMD(custom?.from);
      const to = parseYMD(custom?.to);
      if (!from || !to || diffDays(from, to) < 0 || diffDays(from, to) >= MAX_CUSTOM_DAYS) {
        return resolveRange("30d", tz, now);
      }
      startL = from;
      endL = addDays(to, 1);
      break;
    }
  }

  const days = diffDays(startL!, endL!);
  if (!prevStartL! || !prevEndL!) {
    prevEndL = startL!;
    prevStartL = addDays(startL!, -days);
  }

  return {
    key,
    label: key === "custom" ? `${formatYMD(startL!)} – ${formatYMD(addDays(endL!, -1))}` : RANGE_LABELS[key],
    start: zonedMidnight(startL!, tz),
    end: zonedMidnight(endL!, tz),
    prevStart: zonedMidnight(prevStartL!, tz),
    prevEnd: zonedMidnight(prevEndL!, tz),
    startLocal: startL!,
    prevStartLocal: prevStartL!,
    days,
  };
}

export function defaultGranularity(days: number): Granularity {
  if (days <= 2) return "hour";
  if (days > 120) return "week";
  return "day";
}

// Bucket keys in the same text format Postgres produces with
// to_char(date_trunc(g, ts AT TIME ZONE tz), 'YYYY-MM-DD HH24').
export function bucketKeys(startLocal: YMD, days: number, g: Granularity): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < days; i++) {
    const day = addDays(startLocal, i);
    if (g === "hour") {
      for (let h = 0; h < 24; h++) keys.push(`${formatYMD(day)} ${String(h).padStart(2, "0")}`);
      continue;
    }
    let k: YMD = day;
    if (g === "week") {
      const dow = (new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay() + 6) % 7; // Monday = 0
      k = addDays(day, -dow);
    } else if (g === "month") {
      k = { y: day.y, m: day.m, d: 1 };
    }
    const key = `${formatYMD(k)} 00`;
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function bucketLabel(key: string, g: Granularity) {
  const [date, hour] = key.split(" ");
  const [y, m, d] = date.split("-").map(Number);
  if (g === "hour") {
    const h = Number(hour);
    return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
  }
  if (g === "month") return `${MONTHS[m - 1]} ${y}`;
  return `${MONTHS[m - 1]} ${d}`;
}
