import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import type { ProfileRow } from "@/types/database";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function requireApiUser(): Promise<
  { profile: ProfileRow } | { error: NextResponse }
> {
  try {
    const { profile } = await getSessionProfile();
    if (!profile || profile.status !== "active") {
      return { error: jsonError("Your account is not active.", 403) };
    }
    return { profile };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return { error: jsonError(message, 401) };
  }
}

export async function requireApiAdmin(): Promise<
  { profile: ProfileRow } | { error: NextResponse }
> {
  const result = await requireApiUser();
  if ("error" in result) return result;
  if (result.profile.role !== "admin") return { error: jsonError("Administrator access is required.", 403) };
  return result;
}
