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
  DISCORD_ROLE_ID: z.string().optional(), // ECHELON DASHBOARD role
  DISCORD_COURSE_ROLE_ID: z.string().optional(), // COURSE MEMBER role
  DISCORD_CIRCLE_ROLE_ID: z.string().optional(), // INNER CIRCLE role
  // Stripe
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_ID: z.string().optional(), // Echelon Dashboard $10/mo
  STRIPE_PRICE_COURSE: z.string().optional(), // Echelon Course $20/mo
  STRIPE_PRICE_BUNDLE: z.string().optional(), // All-Access bundle
  STRIPE_PRICE_CIRCLE: z.string().optional(), // Inner Circle add-on
  // Channel where opted-in milestone announcements are posted (#wins-and-milestones)
  DISCORD_WINS_CHANNEL_ID: z.string().default("1581037446307520592"),
  // Shopify app (Dev Dashboard → app → Settings)
  SHOPIFY_CLIENT_ID: z.string().optional(),
  SHOPIFY_CLIENT_SECRET: z.string().optional(),
  // eBay app (developer.ebay.com → Application Keys)
  EBAY_CLIENT_ID: z.string().optional(),
  EBAY_CLIENT_SECRET: z.string().optional(),
  EBAY_RUNAME: z.string().optional(),
  // Token typed into eBay's account-deletion notification settings (32–80 letters, numbers, _ or -)
  EBAY_VERIFICATION_TOKEN: z.string().optional(),
  // Meta app with the Marketing API (developers.facebook.com → app → Settings → Basic)
  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  // TikTok API for Business app (business-api.tiktok.com → My Apps)
  TIKTOK_APP_ID: z.string().optional(),
  TIKTOK_APP_SECRET: z.string().optional(),
  // Comma-separated emails that can manage course lessons
  ADMIN_EMAILS: z.string().optional(),
  // Vercel sends this as a Bearer token to scheduled jobs
  CRON_SECRET: z.string().optional(),
  // Public link to the free Lesson 1 MP4 on the homepage (e.g. from Bunny Stream)
  LESSON1_VIDEO_URL: z.string().url().optional().or(z.literal("").transform(() => undefined)),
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

export const billingEnabled = () =>
  Boolean(env().STRIPE_SECRET_KEY && (env().STRIPE_PRICE_ID || env().STRIPE_PRICE_COURSE || env().STRIPE_PRICE_BUNDLE || env().STRIPE_PRICE_CIRCLE));

export const discordRoleSyncEnabled = () => Boolean(env().DISCORD_BOT_TOKEN && env().DISCORD_GUILD_ID);

export const isAdminEmail = (email: string) =>
  (env().ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());

export const shopifyEnabled = () => Boolean(env().SHOPIFY_CLIENT_ID && env().SHOPIFY_CLIENT_SECRET);

export const ebayEnabled = () => Boolean(env().EBAY_CLIENT_ID && env().EBAY_CLIENT_SECRET && env().EBAY_RUNAME);

export const metaAdsEnabled = () => Boolean(env().META_APP_ID && env().META_APP_SECRET);

export const tiktokAdsEnabled = () => Boolean(env().TIKTOK_APP_ID && env().TIKTOK_APP_SECRET);
