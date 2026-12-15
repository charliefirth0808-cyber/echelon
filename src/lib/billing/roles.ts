import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { setDiscordRole } from "@/lib/discord-role";
import { activeGrants, grantEntitlements, userEntitlements } from "./access";
import { discordRoleFor, type Entitlement } from "./plans";

const ENTS: Entitlement[] = ["commerce", "course", "circle"];
const label = (e: Entitlement) => ({ course: "course", commerce: "dashboard", circle: "Inner Circle" })[e];

// Adds/removes Discord roles for entitlements that changed between `before` and `after`.
export async function applyRoleChanges(userId: string, before: Set<Entitlement>, after: Set<Entitlement>) {
  const changed = ENTS.filter((e) => before.has(e) !== after.has(e));
  if (!changed.length) return;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { discordId: true } });
  for (const ent of changed) {
    const result = await setDiscordRole(user?.discordId, discordRoleFor(ent), after.has(ent));
    if (!result.startsWith("skipped")) {
      await logActivity(userId, "discord.role", `Discord ${label(ent)} role: ${result}`, { level: result.startsWith("failed") ? "error" : "info" });
    }
  }
}

// Gives a member every role their current access includes (used after linking Discord).
export async function grantCurrentRoles(user: { id: string; email: string }) {
  const { ents } = await userEntitlements(user);
  await applyRoleChanges(user.id, new Set(), ents);
}

// Current entitlements from free grants only, for a user id.
export async function grantEntsForUser(userId: string) {
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { email: true } });
  return user ? grantEntitlements(await activeGrants(user.email)) : new Set<Entitlement>();
}
