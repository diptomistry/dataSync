import "server-only";
import { z } from "zod";
import { isSupabaseConfigured as isPublicSupabaseConfigured } from "@/config/public-env";

const optionalString = z.string().optional().default("");

const serverSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: optionalString,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  INITIAL_ADMIN_EMAILS: optionalString,
  CLOUDFLARE_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET_NAME: optionalString,
  R2_ENDPOINT: optionalString,
  OPENAI_API_KEY: optionalString,
  OPENAI_MODEL: z.string().optional().default("gpt-4o-mini"),
  CRON_SECRET: optionalString,
  UPLOAD_RETENTION_DAYS: z.coerce.number().optional().default(7),
  RESULTS_RETENTION_DAYS: z.coerce.number().optional().default(30),
  EXPORT_RETENTION_DAYS: z.coerce.number().optional().default(7),
});

export type ServerEnv = z.infer<typeof serverSchema>;

export function readServerEnv(): ServerEnv {
  return serverSchema.parse(process.env);
}

export function requireServerEnv(): ServerEnv {
  const env = readServerEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }
  return env;
}

export function isSupabaseConfigured(): boolean {
  return isPublicSupabaseConfigured();
}

export function isR2Configured(env = readServerEnv()): boolean {
  return Boolean(
    env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY &&
      env.R2_BUCKET_NAME &&
      env.R2_ENDPOINT,
  );
}

export function isOpenAiConfigured(env = readServerEnv()): boolean {
  return Boolean(env.OPENAI_API_KEY);
}

export function initialAdminEmails(env: { INITIAL_ADMIN_EMAILS?: string } = readServerEnv()): string[] {
  return (env.INITIAL_ADMIN_EMAILS ?? "").split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function integrationStatus() {
  const env = readServerEnv();
  return {
    supabase: isSupabaseConfigured(),
    r2: isR2Configured(env),
    openai: isOpenAiConfigured(env),
    cron: Boolean(env.CRON_SECRET),
  };
}
