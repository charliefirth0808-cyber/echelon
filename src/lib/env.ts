import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  // 32 random bytes, base64. Generate with: openssl rand -base64 32
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, {
      message: "ENCRYPTION_KEY must be 32 bytes, base64-encoded",
    }),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DISCORD_CLIENT_ID: z.string().optional(),
  DISCORD_CLIENT_SECRET: z.string().optional(),
  // Discord bot that grants/removes the member role (Phase 6)
  DISCORD_BOT_TOKEN: z.string().optional(),
  DISCORD_GUILD_ID: z.string().optional(),
  DISCORD_ROLE_ID: z.string().optional(),
  // Stripe
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_ID: z.string().optional(),
});

let cached: z.infer<typeof schema> | null = null;

export function env() {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      throw new Error(`Invalid environment: ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export const discordEnabled = () =>
  Boolean(env().DISCORD_CLIENT_ID && env().DISCORD_CLIENT_SECRET);

export const billingEnabled = () => Boolean(env().STRIPE_SECRET_KEY && env().STRIPE_PRICE_ID);

export const discordRoleSyncEnabled = () =>
  Boolean(env().DISCORD_BOT_TOKEN && env().DISCORD_GUILD_ID && env().DISCORD_ROLE_ID);
