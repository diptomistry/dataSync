import "server-only";
import { initialAdminEmails } from "@/config/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/services/audit";

export async function authorizeSignedInUser(user: {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}) {
  const email = user.email?.trim().toLowerCase();
  if (!email) return { status: "inactive" as const };
  const admin = createAdminClient();
  const now = new Date().toISOString();
  let profile = await loadProfile(admin, user.id);
  if (!profile) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    profile = await loadProfile(admin, user.id);
  }
  if (!profile) throw new Error("Profile was not created for this account.");

  const fullName =
    profile.full_name ||
    stringMeta(user.user_metadata, "full_name") ||
    stringMeta(user.user_metadata, "name");
  const avatar = profile.avatar_url || stringMeta(user.user_metadata, "avatar_url");

  if (profile.status === "active") {
    await admin
      .from("profiles")
      .update({ last_login_at: now, full_name: fullName, avatar_url: avatar, email })
      .eq("id", user.id);
    return { status: "active" as const, role: profile.role };
  }

  const { data: invitation } = await admin
    .from("invitations")
    .select("*")
    .eq("email", email)
    .is("accepted_at", null)
    .maybeSingle();

  if (invitation) {
    await admin
      .from("profiles")
      .update({
        role: invitation.role,
        status: "active",
        invited_by: invitation.invited_by,
        last_login_at: now,
        full_name: fullName,
        avatar_url: avatar,
        email,
      })
      .eq("id", user.id);
    await admin.from("invitations").update({ accepted_at: now }).eq("id", invitation.id);
    await writeAuditLog({
      actorId: invitation.invited_by,
      action: "user.invitation_accepted",
      entityType: "profile",
      entityId: user.id,
      metadata: { email, role: invitation.role },
    });
    return { status: "active" as const, role: invitation.role };
  }

  if (initialAdminEmails().includes(email)) {
    const { data: grant } = await admin
      .from("auth_grants")
      .select("email")
      .eq("email", email)
      .maybeSingle();
    if (!grant) {
      await admin
        .from("profiles")
        .update({
          role: "admin",
          status: "active",
          last_login_at: now,
          full_name: fullName,
          avatar_url: avatar,
          email,
        })
        .eq("id", user.id);
      await admin.from("auth_grants").insert({ email, grant_type: "initial_admin" });
      await writeAuditLog({
        actorId: user.id,
        action: "user.initial_admin_bootstrap",
        entityType: "profile",
        entityId: user.id,
        metadata: { email },
      });
      return { status: "active" as const, role: "admin" as const };
    }
  }

  return { status: "inactive" as const, role: profile.role };
}

async function loadProfile(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
) {
  const { data } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data;
}

function stringMeta(metadata: Record<string, unknown> | undefined, key: string) {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}
