import { inviteSchema } from "@/schemas/api";
import { jsonError, requireApiAdmin } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/services/audit";

export async function POST(request: Request) {
  const auth = await requireApiAdmin();
  if ("error" in auth) return auth.error;
  const body = inviteSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Invalid invitation.");
  const email = body.data.email.toLowerCase();
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("profiles")
    .select("id, status")
    .ilike("email", email)
    .maybeSingle();
  if (existing?.status === "active") return jsonError("That person already has an active account.");
  const { error: inviteError } = await admin.from("invitations").upsert(
    {
      email,
      role: body.data.role,
      invited_by: auth.profile.id,
      accepted_at: null,
    },
    { onConflict: "email" },
  );
  if (inviteError) return jsonError(inviteError.message, 400);
  const { error: authError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { invited_role: body.data.role },
  });
  if (authError && !authError.message.toLowerCase().includes("already")) {
    return jsonError(authError.message, 400);
  }
  await writeAuditLog({
    actorId: auth.profile.id,
    action: "user.invited",
    entityType: "invitation",
    metadata: { email, role: body.data.role },
  });
  return Response.json({ ok: true });
}
