import { z } from "zod";
import { isValidTimeZone } from "@/lib/dates";

export const timezoneSchema = z
  .string()
  .refine(isValidTimeZone, "Pick a valid time zone.");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(254);

export const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: emailSchema,
  password: z
    .string()
    .min(10, "Use at least 10 characters.")
    .max(200, "That password is too long."),
  timezone: z.string().optional().transform((v) => (v && isValidTimeZone(v) ? v : "UTC")),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(200),
});

export type FormState =
  | { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> }
  | undefined;

// Echo back non-secret fields so React's post-submit form reset doesn't wipe them.
export function keep(form: FormData, ...names: string[]) {
  return Object.fromEntries(names.map((n) => [n, String(form.get(n) ?? "")]));
}

export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

// Only same-site relative paths are allowed as a post-login destination.
export function safeNext(v: FormDataEntryValue | string | null | undefined) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : "/app";
}
