import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt, sha256 } from "./crypto";
import { hashPassword, verifyPassword } from "./auth/password";
import { rateLimit } from "./auth/rate-limit";
import { signupSchema } from "./auth/validation";

const key = randomBytes(32).toString("base64");

describe("token encryption", () => {
  it("round-trips and uses a fresh IV each time", () => {
    const a = encrypt("shpat_secret_token", key);
    const b = encrypt("shpat_secret_token", key);
    expect(a).not.toEqual(b);
    expect(a).not.toContain("shpat_secret_token");
    expect(decrypt(a, key)).toBe("shpat_secret_token");
  });
  it("rejects tampering and the wrong key", () => {
    const c = encrypt("token", key);
    const parts = c.split(".");
    parts[3] = Buffer.from("x").toString("base64url");
    expect(() => decrypt(parts.join("."), key)).toThrow();
    expect(() => decrypt(c, randomBytes(32).toString("base64"))).toThrow();
  });
});

describe("passwords", () => {
  it("hashes with argon2id and verifies", async () => {
    const h = await hashPassword("correct-horse-battery");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(h, "correct-horse-battery")).toBe(true);
    expect(await verifyPassword(h, "wrong")).toBe(false);
    expect(await verifyPassword("garbage", "x")).toBe(false);
  });
});

describe("rate limit", () => {
  it("blocks after the limit", () => {
    const k = "t:" + Math.random();
    for (let i = 0; i < 3; i++) expect(rateLimit(k, 3, 60_000).ok).toBe(true);
    expect(rateLimit(k, 3, 60_000).ok).toBe(false);
  });
});

describe("validation", () => {
  it("normalizes email and enforces password length", () => {
    const ok = signupSchema.safeParse({ name: " A ", email: " Me@Example.COM ", password: "0123456789" });
    expect(ok.success && ok.data.email).toBe("me@example.com");
    expect(signupSchema.safeParse({ name: "A", email: "a@b.co", password: "short" }).success).toBe(false);
  });
  it("hashes session tokens deterministically", () => {
    expect(sha256("abc")).toHaveLength(64);
    expect(sha256("abc")).toBe(sha256("abc"));
  });
});
