import "server-only";
import { discordRoleSyncEnabled, env } from "@/lib/env";

const API = "https://discord.com/api/v10";
const headers = () => ({ Authorization: `Bot ${env().DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" });

export interface Embed {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
  url?: string;
}
export const EMERALD = 0x10b981;
export const AMBER = 0xf59e0b;
export const RED = 0xef4444;

async function call(path: string, init: RequestInit) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`${API}${path}`, { ...init, headers: { ...headers(), ...(init.headers as Record<string, string> | undefined) }, cache: "no-store" });
    if (res.status === 429) {
      const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
      await new Promise((r) => setTimeout(r, Math.min(5, body.retry_after ?? 1) * 1000));
      continue;
    }
    return res;
  }
  return null;
}

/** Sends a DM from the Echelon bot. Returns false if the member has DMs closed or isn't reachable. */
export async function sendDM(discordUserId: string, content: string, embeds: Embed[] = []): Promise<boolean> {
  if (!discordRoleSyncEnabled()) return false;
  const ch = await call("/users/@me/channels", { method: "POST", body: JSON.stringify({ recipient_id: discordUserId }) });
  if (!ch?.ok) return false;
  const { id } = (await ch.json()) as { id: string };
  const msg = await call(`/channels/${id}/messages`, { method: "POST", body: JSON.stringify({ content, embeds, allowed_mentions: { parse: [] } }) });
  return Boolean(msg?.ok);
}

export async function postToChannel(channelId: string, content: string, embeds: Embed[] = [], mentionUserId?: string): Promise<boolean> {
  if (!discordRoleSyncEnabled()) return false;
  const res = await call(`/channels/${channelId}/messages`, {
    method: "POST",
    body: JSON.stringify({ content, embeds, allowed_mentions: { users: mentionUserId ? [mentionUserId] : [] } }),
  });
  return Boolean(res?.ok);
}

let roleCache: { id: string; name: string }[] | null = null;
/** Finds a server role by name, creating it (with a colour) the first time. */
export async function ensureRole(name: string, color: number): Promise<string | null> {
  if (!discordRoleSyncEnabled()) return null;
  const guild = env().DISCORD_GUILD_ID;
  if (!roleCache) {
    const res = await call(`/guilds/${guild}/roles`, { method: "GET" });
    if (!res?.ok) return null;
    roleCache = (await res.json()) as { id: string; name: string }[];
  }
  const found = roleCache.find((r) => r.name === name);
  if (found) return found.id;
  const res = await call(`/guilds/${guild}/roles`, { method: "POST", body: JSON.stringify({ name, color, hoist: false, mentionable: false }) });
  if (!res?.ok) return null;
  const role = (await res.json()) as { id: string; name: string };
  roleCache.push(role);
  return role.id;
}

export async function addRole(discordUserId: string, roleId: string, reason: string) {
  const res = await call(`/guilds/${env().DISCORD_GUILD_ID}/members/${discordUserId}/roles/${roleId}`, {
    method: "PUT",
    headers: { ...headers(), "X-Audit-Log-Reason": reason },
  });
  return res?.status === 204;
}
