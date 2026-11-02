import { createClient } from "@/lib/supabase/server";
import type { ProfileRow } from "@/types/database";

export async function getSessionProfile(): Promise<{
  userId: string | null;
  profile: ProfileRow | null;
}> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { userId: null, profile: null };
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", data.user.id)
    .maybeSingle();
  return { userId: data.user.id, profile };
}

export async function requireActiveProfile(): Promise<ProfileRow> {
  const { profile } = await getSessionProfile();
  if (!profile || profile.status !== "active") {
    throw new Error("Unauthorized");
  }
  return profile;
}
