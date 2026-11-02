import { completeComparisonSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { addDays, retentionPolicy } from "@/lib/retention/retention";
import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/services/audit";
import type { Json } from "@/types/database";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const body = completeComparisonSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Invalid comparison summary.");
  const supabase = await createClient();
  const summary = body.data.summary;
  const now = new Date();
  const { error } = await supabase
    .from("comparisons")
    .update({
      status: "completed",
      legacy_sheet_name: body.data.legacySheetName,
      target_sheet_name: body.data.targetSheetName,
      mapping_config_id: body.data.mappingConfigId,
      mapping_snapshot: body.data.mappingSnapshot as Json,
      primary_key_config: body.data.primaryKeyConfig as Json,
      normalization_config: body.data.normalizationConfig as unknown as Json,
      summary: summary as unknown as Json,
      legacy_row_count: summary.legacyRowCount,
      target_row_count: summary.targetRowCount,
      fully_matched_count: summary.fullyMatchedCount,
      mismatched_count: summary.mismatchedCount,
      missing_in_legacy_count: summary.missingInLegacyCount,
      missing_in_target_count: summary.missingInTargetCount,
      mismatched_cells_count: summary.mismatchedCellsCount,
      match_percentage: summary.matchPercentage,
      started_at: now.toISOString(),
      completed_at: now.toISOString(),
      results_expires_at: addDays(now, retentionPolicy().resultsDays).toISOString(),
      error_message: null,
    })
    .eq("id", id)
    .eq("created_by", auth.profile.id);
  if (error) return jsonError(error.message, 400);
  await writeAuditLog({
    actorId: auth.profile.id,
    action: "comparison.completed",
    entityType: "comparison",
    entityId: id,
    metadata: { matchPercentage: summary.matchPercentage },
  });
  return Response.json({ ok: true });
}
