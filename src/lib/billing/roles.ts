import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/activity";
import { setDiscordRole } from "@/lib/discord-role";
import { activeGrants, entitlementsOf, getSubscription, grantEntitlements } from "./access";
import { discordRoleFor, type Entitlement } from "./plans";

const ENTS: Entitlement[] = ["commerce", "course"];
const label = (e: Entitlement) => (e === "course" ? "course" : "dashboard");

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
  const [sub, grants] = await Promise.all([getSubscription(user.id), activeGrants(user.email)]);
  const now = new Set<Entitlement>([...entitlementsOf(sub), ...grantEntitlements(grants)]);
  await applyRoleChanges(user.id, new Set(), now);
}

// Current entitlements from free grants only, for a user id.
export async function grantEntsForUser(userId: string) {
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { email: true } });
  return user ? grantEntitlements(await activeGrants(user.email)) : new Set<Entitlement>();
}
