"use client";

import { createBrowserClient } from "@supabase/ssr";
import { isSupabaseConfigured, publicSupabaseEnv } from "@/config/public-env";
import type { Database } from "@/types/database";

export function createClient() {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured.");
  }
  const env = publicSupabaseEnv();
  return createBrowserClient<Database>(env.url, env.anonKey);
}
