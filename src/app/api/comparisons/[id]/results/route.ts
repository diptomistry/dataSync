import { resultBatchSchema } from "@/schemas/api";
import { jsonError, requireApiUser } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const body = resultBatchSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Invalid results.");
  const supabase = await createClient();
  const { data: comparison } = await supabase
    .from("comparisons")
    .select("id, created_by")
    .eq("id", id)
    .maybeSingle();
  if (!comparison || comparison.created_by !== auth.profile.id) {
    return jsonError("Comparison not found.", 404);
  }
  if (body.data.replace) {
    const { error } = await supabase.from("comparison_results").delete().eq("comparison_id", id);
    if (error) return jsonError(error.message, 400);
  }
  if (body.data.records.length === 0) return Response.json({ inserted: 0 });
  const { error } = await supabase.from("comparison_results").insert(
    body.data.records.map((record) => ({
      comparison_id: id,
      record_key: record.recordKey as Json,
      record_key_hash: record.recordKeyHash,
      record_key_text: record.recordKeyText,
      status: record.status,
      legacy_values: record.legacyValues as Json,
      target_values: record.targetValues as Json,
      mismatched_columns: record.mismatchedColumns,
    })),
  );
  if (error) return jsonError(error.message, 400);
  return Response.json({ inserted: body.data.records.length });
}
