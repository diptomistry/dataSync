import { mappingSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/services/audit";
import type { Json } from "@/types/database";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const body = mappingSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Invalid mapping.");
  if (body.data.isShared && auth.profile.role !== "admin") {
    return jsonError("Only administrators can share mappings.", 403);
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("mapping_configs")
    .insert({
      name: body.data.name,
      description: body.data.description ?? null,
      owner_id: auth.profile.id,
      is_shared: body.data.isShared,
      source_headers: body.data.sourceHeaders as Json,
      target_headers: body.data.targetHeaders as Json,
      mappings: body.data.mappings as Json,
      primary_key_config: body.data.primaryKeyConfig as Json,
      normalization_config: body.data.normalizationConfig as unknown as Json,
    })
    .select("id")
    .single();
  if (error) return jsonError(error.message, 400);
  if (body.data.isShared) {
    await writeAuditLog({
      actorId: auth.profile.id,
      action: "mapping.shared",
      entityType: "mapping_config",
      entityId: data.id,
      metadata: { name: body.data.name },
    });
  }
  return Response.json({ id: data.id });
}
