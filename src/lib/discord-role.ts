import "server-only";
import { discordRoleSyncEnabled, env } from "@/lib/env";

// Adds or removes a role in the Echelon Discord server.
// Needs a bot in the server with "Manage Roles", ranked above the roles it grants.
// Returns a short result for the activity log; never throws.
export async function setDiscordRole(discordUserId: string | null | undefined, roleId: string | undefined, grant: boolean): Promise<string> {
  if (!discordRoleSyncEnabled() || !roleId) return "skipped: Discord bot not configured";
  if (!discordUserId) return "skipped: no Discord account linked";
  const { DISCORD_BOT_TOKEN, DISCORD_GUILD_ID } = env();
  const url = `https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}/members/${discordUserId}/roles/${roleId}`;
  try {
    const res = await fetch(url, {
      method: grant ? "PUT" : "DELETE",
      headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}`, "X-Audit-Log-Reason": grant ? "Echelon membership active" : "Echelon membership ended" },
    });
    if (res.status === 204) return grant ? "role granted" : "role removed";
    if (res.status === 404) return "failed: member is not in the Discord server";
    return `failed: Discord returned ${res.status}`;
  } catch {
    return "failed: could not reach Discord";
  }
}
