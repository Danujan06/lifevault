import "server-only";
import { z } from "zod";

/**
 * Runtime configuration. Parsed lazily so `next build` works without secrets.
 * Never log the parsed object: it contains secrets.
 */
const boolString = z
  .enum(["true", "false", ""])
  .optional()
  .transform((v) => v === "true");

const schema = z.object({
  LV_STORE: z.enum(["memory", "sheets"]).default("memory"),
  LV_ALLOWED_EMAIL: z.string().email().optional(),
  LV_SESSION_SECRET: z.string().min(32, "LV_SESSION_SECRET must be at least 32 characters"),
  LV_MASTER_KEYS: z.string().min(1, "LV_MASTER_KEYS is required"),
  LV_ACTIVE_KEY_ID: z.string().min(1, "LV_ACTIVE_KEY_ID is required"),
  LV_PIN_IDLE_MINUTES: z.coerce.number().int().min(1).max(120).default(5),
  LV_DEV_LOGIN: boolString,
  LV_TIMEZONE: z.string().default("Asia/Colombo"),
  LV_CURRENCY: z.string().length(3).default("LKR"),
  LV_APP_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  LV_SPREADSHEET_ID: z.string().optional(),
  LV_DRIVE_FOLDER_ID: z.string().optional(),
  // Phase 5: notifications
  CRON_SECRET: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  /** "mailto:..." or an https URL; defaults to the app's own URL. */
  VAPID_SUBJECT: z.string().optional(),
  /** Local dev / e2e only: record pushes instead of sending them. Ignored on Vercel. */
  LV_PUSH_DRY_RUN: boolString,
  /** Claude connector key (spike; at least 32 characters). Unset = /api/mcp refuses every call. */
  LV_MCP_KEY: z.string().min(32).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Only report which variables are wrong, never their values.
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid LifeVault configuration: ${problems}`);
  }
  const e = parsed.data;
  if (isOnVercel()) {
    if (e.LV_STORE !== "sheets") throw new Error("LV_STORE must be 'sheets' on Vercel");
    if (!e.LV_ALLOWED_EMAIL) throw new Error("LV_ALLOWED_EMAIL is required on Vercel");
  }
  if (e.LV_STORE === "sheets") {
    for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "LV_SPREADSHEET_ID"] as const) {
      if (!e[k]) throw new Error(`${k} is required when LV_STORE=sheets`);
    }
  }
  cached = e;
  return e;
}

/** Vercel sets VERCEL=1 in every deployment environment (production and preview). */
export function isOnVercel(): boolean {
  return process.env.VERCEL === "1";
}

/**
 * The dev login button bypasses Google sign-in. It is only ever allowed off Vercel,
 * and only when explicitly enabled, so a stray env var can't open a deployed app.
 */
export function devLoginAllowed(): boolean {
  return process.env.LV_DEV_LOGIN === "true" && !isOnVercel();
}

export function googleSignInConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.LV_ALLOWED_EMAIL);
}

/** Push can be sent when both VAPID keys are configured (or in the local dry-run mode). */
export function pushConfigured(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function pushDryRun(): boolean {
  return process.env.LV_PUSH_DRY_RUN === "true" && !isOnVercel();
}

/** For tests only. */
export function resetEnvCache() {
  cached = null;
}
