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
  if (!profile) {
    // The auth trigger only fires on user creation, so users created before the
    // schema was applied have no profile. Create it here (inactive by default).
    const { data: created, error } = await admin
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email,
          full_name: stringMeta(user.user_metadata, "full_name") || stringMeta(user.user_metadata, "name"),
          avatar_url: stringMeta(user.user_metadata, "avatar_url"),
          status: "inactive",
        },
        { onConflict: "id" },
      )
      .select("*")
      .single();
    if (error || !created) {
      throw new Error(`Profile was not created for this account: ${error?.message ?? "no row returned"}`);
    }
    profile = created;
  }

  const fullName =
    profile.full_name ||
    stringMeta(user.user_metadata, "full_name") ||
    stringMeta(user.user_metadata, "name");
  const avatar = profile.avatar_url || stringMeta(user.user_metadata, "avatar_url");

  // Emails listed in INITIAL_ADMIN_EMAILS are always active admins.
  if (initialAdminEmails().includes(email)) {
    const wasAdmin = profile.status === "active" && profile.role === "admin";
    const { error } = await admin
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
    if (error) throw new Error(`Could not activate initial admin: ${error.message}`);
    if (!wasAdmin) {
      await admin
        .from("auth_grants")
        .upsert({ email, grant_type: "initial_admin" }, { onConflict: "email", ignoreDuplicates: true });
      await writeAuditLog({
        actorId: user.id,
        action: "user.initial_admin_bootstrap",
        entityType: "profile",
        entityId: user.id,
        metadata: { email },
      });
    }
    return { status: "active" as const, role: "admin" as const };
  }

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

  return { status: "inactive" as const, role: profile.role };
}

async function loadProfile(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
) {
  const { data, error } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw new Error(`Could not load profile: ${error.message}`);
  return data;
}

function stringMeta(metadata: Record<string, unknown> | undefined, key: string) {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}
