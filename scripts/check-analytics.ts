import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadDemoData, removeDemoData } from "@/lib/demo";
import { dashboardData } from "@/lib/analytics";
import { resolveRange } from "@/lib/dates";

async function main() {
  const [u] = await db.insert(schema.users).values({ email: `check${Date.now()}@x.test`, passwordHash: "x", timezone: "America/New_York" }).returning();
  const t0 = Date.now();
  await loadDemoData(u.id);
  console.log("demo load ms", Date.now() - t0);
  const counts = await db.execute(sql`select (select count(*) from orders where user_id=${u.id}) o, (select count(*) from order_lines where user_id=${u.id}) l`);
  console.log("rows", counts.rows[0]);
  for (const key of ["today", "30d", "last_month"] as const) {
    const range = resolveRange(key, "America/New_York");
    const t1 = Date.now();
    const d = await dashboardData({ userId: u.id, tz: "America/New_York", range, filter: { kind: "all" }, granularity: key === "today" ? "hour" : "day" });
    const ms = Date.now() - t1;
    // independent raw check
    const raw = await db.execute(sql`select count(*) c, sum(subtotal_cents-discount_cents+shipping_cents) r, sum(refunded_cents) rf from orders where user_id=${u.id} and fulfillment_status<>'cancelled' and placed_at >= ${range.start.toISOString()} and placed_at < ${range.end.toISOString()}`);
    const seriesRev = d.points.reduce((a, p) => a + p.revenue, 0);
    const storeRev = d.comparison.reduce((a, s) => a + s.revenue, 0);
    console.log(key, { ms, rev: d.cur.revenue, raw: Number(raw.rows[0].r), seriesRev, storeRev, orders: d.cur.orders, rawOrders: Number(raw.rows[0].c), prevRev: d.prev.revenue, profit: d.cur.profit, cov: d.cur.costCoverage, points: d.points.length, best: d.best[0]?.title, insights: d.insights.length });
  }
  console.log(resolveRange("30d", "America/New_York").label);
  const d = await dashboardData({ userId: u.id, tz: "America/New_York", range: resolveRange("30d", "America/New_York"), filter: { kind: "platform", id: "ebay" }, granularity: "week" });
  console.log("ebay only stores:", d.comparison.map((c) => c.name), "weekly points", d.points.length, d.insights);
  await removeDemoData(u.id);
  const left = await db.execute(sql`select (select count(*) from orders where user_id=${u.id}) o, (select count(*) from stores where user_id=${u.id}) s`);
  console.log("after remove", left.rows[0]);
  await db.delete(schema.users).where(sql`id=${u.id}`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
