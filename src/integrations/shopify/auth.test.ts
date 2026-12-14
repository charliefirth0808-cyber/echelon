import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

process.env.DATABASE_URL ??= "postgres://x@localhost/x";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 1).toString("base64");
process.env.SHOPIFY_CLIENT_ID = "cid";
process.env.SHOPIFY_CLIENT_SECRET = "hush";

describe("shopify auth helpers", async () => {
  const { normalizeShop, verifyQueryHmac, verifyWebhookHmac } = await import("./auth");

  it("normalizes store addresses", () => {
    expect(normalizeShop("My-Store")).toBe("my-store.myshopify.com");
    expect(normalizeShop("https://my-store.myshopify.com/admin")).toBe("my-store.myshopify.com");
    expect(normalizeShop("admin.shopify.com/store/cool-shop/orders")).toBe("cool-shop.myshopify.com");
    expect(normalizeShop("evil.com")).toBeNull();
    expect(normalizeShop("my-store.myshopify.com.evil.com")).toBeNull();
    expect(normalizeShop("")).toBeNull();
  });

  it("verifies query hmac", () => {
    const p = new URLSearchParams({ shop: "a.myshopify.com", code: "x", timestamp: "1", state: "s" });
    const msg = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("&");
    p.set("hmac", createHmac("sha256", "hush").update(msg).digest("hex"));
    expect(verifyQueryHmac(p)).toBe(true);
    p.set("code", "y");
    expect(verifyQueryHmac(p)).toBe(false);
  });

  it("verifies webhook hmac", () => {
    const body = '{"id":1}';
    const sig = createHmac("sha256", "hush").update(body).digest("base64");
    expect(verifyWebhookHmac(body, sig)).toBe(true);
    expect(verifyWebhookHmac(body + " ", sig)).toBe(false);
    expect(verifyWebhookHmac(body, null)).toBe(false);
  });
});
