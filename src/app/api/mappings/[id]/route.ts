import { mappingSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/services/audit";
import type { Json } from "@/types/database";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const body = mappingSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Invalid mapping.");
  if (body.data.isShared && auth.profile.role !== "admin") {
    return jsonError("Only administrators can share mappings.", 403);
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("mapping_configs")
    .update({
      name: body.data.name,
      description: body.data.description ?? null,
      is_shared: body.data.isShared,
      source_headers: body.data.sourceHeaders as Json,
      target_headers: body.data.targetHeaders as Json,
      mappings: body.data.mappings as Json,
      primary_key_config: body.data.primaryKeyConfig as Json,
      normalization_config: body.data.normalizationConfig as unknown as Json,
    })
    .eq("id", id);
  if (error) return jsonError(error.message, 400);
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const supabase = await createClient();
  const { error } = await supabase.from("mapping_configs").delete().eq("id", id);
  if (error) return jsonError(error.message, 400);
  await writeAuditLog({
    actorId: auth.profile.id,
    action: "mapping.deleted",
    entityType: "mapping_config",
    entityId: id,
  });
  return Response.json({ ok: true });
}
