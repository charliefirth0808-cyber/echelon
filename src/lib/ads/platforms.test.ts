import { describe, expect, it } from "vitest";
import { isAdPlatform, metaDayRows, tiktokDayRows } from "./platforms";

describe("metaDayRows", () => {
  const spend = [
    { ad_id: "11", ad_name: "Pillow UGC", date_start: "2026-12-28", spend: "25.50" },
    { ad_id: "11", ad_name: "Pillow UGC", date_start: "2026-12-29", spend: "30" },
    { ad_id: "22", ad_name: "Demo video", date_start: "2026-12-29", spend: "12.345" },
  ];

  it("joins purchases to spend by ad and day", () => {
    const rows = metaDayRows(spend, [
      { ad_id: "11", date_start: "2026-12-29", actions: [{ action_type: "link_click", value: "40" }, { action_type: "purchase", value: "3" }], action_values: [{ action_type: "purchase", value: "149.97" }] },
    ]);
    expect(rows).toEqual([
      { externalId: "11", name: "Pillow UGC", day: "2026-12-28", spendCents: 2550, orders: 0, revenueCents: 0 },
      { externalId: "11", name: "Pillow UGC", day: "2026-12-29", spendCents: 3000, orders: 3, revenueCents: 14997 },
      { externalId: "22", name: "Demo video", day: "2026-12-29", spendCents: 1235, orders: 0, revenueCents: 0 },
    ]);
  });

  it("counts a purchase once when Meta lists it under several names", () => {
    const [row] = metaDayRows(spend.slice(0, 1), [
      {
        ad_id: "11",
        date_start: "2026-12-28",
        actions: [{ action_type: "offsite_conversion.fb_pixel_purchase", value: "2" }, { action_type: "purchase", value: "2" }, { action_type: "omni_purchase", value: "2" }],
        action_values: [{ action_type: "purchase", value: "80" }, { action_type: "omni_purchase", value: "80" }],
      },
    ]);
    expect(row.orders).toBe(2);
    expect(row.revenueCents).toBe(8000);
  });

  it("skips rows without an ad id or a day, and purchases with no spend row", () => {
    expect(metaDayRows([{ ad_name: "x", date_start: "2026-12-28", spend: "5" }, { ad_id: "1", spend: "5" }], [{ ad_id: "9", date_start: "2026-12-28", actions: [{ action_type: "purchase", value: "1" }] }])).toEqual([]);
  });

  it("treats junk numbers as zero", () => {
    const [row] = metaDayRows([{ ad_id: "1", date_start: "2026-12-28", spend: "abc" }], [{ ad_id: "1", date_start: "2026-12-28", actions: [{ action_type: "purchase", value: "-4" }] }]);
    expect(row).toMatchObject({ spendCents: 0, orders: 0, revenueCents: 0 });
  });
});

describe("tiktokDayRows", () => {
  it("reads spend, purchases and purchase value, and trims the day", () => {
    expect(
      tiktokDayRows([
        { dimensions: { ad_id: "1700013373458754", stat_time_day: "2026-12-29 00:00:00" }, metrics: { ad_name: "Hook 2", spend: "20.99", complete_payment: "2", total_complete_payment_rate: "89.98" } },
      ]),
    ).toEqual([{ externalId: "1700013373458754", name: "Hook 2", day: "2026-12-29", spendCents: 2099, orders: 2, revenueCents: 8998 }]);
  });

  it("drops days with nothing spent and nothing sold", () => {
    expect(tiktokDayRows([{ dimensions: { ad_id: 5, stat_time_day: "2026-12-29 00:00:00" }, metrics: { spend: "0.00", complete_payment: "0", total_complete_payment_rate: "0.00" } }, { dimensions: { stat_time_day: "2026-12-29 00:00:00" }, metrics: { spend: "9" } }])).toEqual([]);
  });
});

describe("isAdPlatform", () => {
  it("only accepts the platforms that can connect", () => {
    expect(isAdPlatform("meta")).toBe(true);
    expect(isAdPlatform("tiktok")).toBe(true);
    expect(isAdPlatform("google")).toBe(false);
  });
});
