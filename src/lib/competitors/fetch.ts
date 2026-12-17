import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Fetches pages on hosts that members type in. Every hop is checked so a link can't
// point the server at itself or a private network (SSRF), and bodies are size- and time-capped.

const MAX_BYTES = 6 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const UA = "Mozilla/5.0 (compatible; EchelonStoreCheck/1.0; +https://echelon-eight-kappa.vercel.app)";

function privateV4(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
}
function privateIp(ip: string) {
  if (isIP(ip) === 4) return privateV4(ip);
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateV4(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
}

export class ScanError extends Error {}

/** Turns what a member typed ("store.com", "https://store.com/products/x") into a bare public hostname. */
export function normalizeHost(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || isIP(host) || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost") return null;
  return host;
}

async function assertPublic(host: string) {
  if (isIP(host)) throw new ScanError("That link points to an IP address, not a store.");
  const addrs = await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new ScanError(`Couldn't find ${host}. Check the link.`);
  if (addrs.some((a) => privateIp(a.address))) throw new ScanError("That link isn't a public website.");
}

export interface Page {
  url: string;
  status: number;
  body: string;
}

/** GET a page on a public host, following up to 4 redirects (each re-checked). Returns null body on 4xx/5xx. */
export async function safeGet(url: string): Promise<Page> {
  let current = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    if (current.protocol !== "https:" && current.protocol !== "http:") throw new ScanError("Unsupported link.");
    await assertPublic(current.hostname);
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": UA, accept: "text/html,application/json;q=0.9,*/*;q=0.5" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, current);
      await res.body?.cancel();
      continue;
    }
    if (!res.body) return { url: current.toString(), status: res.status, body: "" };
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
    return { url: current.toString(), status: res.status, body: Buffer.concat(chunks).toString("utf8") };
  }
  throw new ScanError("Too many redirects.");
}
