import { userUpdateSchema } from "@/schemas/api";
import { jsonError, requireApiAdmin } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/services/audit";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const body = userUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid user update.");
  if (id === auth.profile.id && body.data.status === "inactive") {
    return jsonError("You cannot deactivate your own account.");
  }
  const admin = createAdminClient();
  if (body.data.role === "user" || body.data.status === "inactive") {
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("status", "active");
    const { data: target } = await admin.from("profiles").select("role, status").eq("id", id).maybeSingle();
    const removesLastAdmin =
      target?.role === "admin" &&
      target.status === "active" &&
      (body.data.role === "user" || body.data.status === "inactive") &&
      (count ?? 0) <= 1;
    if (removesLastAdmin) return jsonError("Keep at least one active administrator.");
  }
  const update: { role?: "admin" | "user"; status?: "active" | "inactive" } = {};
  if (body.data.role) update.role = body.data.role;
  if (body.data.status) update.status = body.data.status;
  const { error } = await admin.from("profiles").update(update).eq("id", id);
  if (error) return jsonError(error.message, 400);
  await writeAuditLog({
    actorId: auth.profile.id,
    action: body.data.role ? "user.role_changed" : "user.status_changed",
    entityType: "profile",
    entityId: id,
    metadata: body.data,
  });
  return Response.json({ ok: true });
}
