import { jsonError, requireApiUser } from "@/lib/api";
import { createObjectKey } from "@/lib/cloudflare-r2/keys";
import { generateDownloadUrl, putObject } from "@/lib/cloudflare-r2/storage";
import { buildComparisonWorkbook } from "@/lib/excel/export";
import type { ComparisonRecord, ComparisonSummary } from "@/lib/comparison/engine";
import { addDays, retentionPolicy } from "@/lib/retention/retention";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ColumnMapping } from "@/types/domain";
import type { Json } from "@/types/database";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const supabase = await createClient();
  const { data: comparison } = await supabase.from("comparisons").select("*").eq("id", id).maybeSingle();
  if (!comparison) return jsonError("Comparison not found.", 404);
  if (comparison.status !== "completed") return jsonError("Finish the comparison before exporting.");
  const { data: results, error } = await supabase
    .from("comparison_results")
    .select("*")
    .eq("comparison_id", id)
    .order("record_key_text", { ascending: true })
    .limit(20000);
  if (error) return jsonError(error.message, 400);
  if ((results ?? []).length === 0) {
    const expired =
      comparison.results_expires_at != null &&
      new Date(comparison.results_expires_at).getTime() <= Date.now();
    return jsonError(
      expired
        ? "Detailed results have expired and the report cannot be regenerated."
        : "This comparison has no detailed results to export.",
      410,
    );
  }
  const { data: files } = await supabase
    .from("comparison_files")
    .select("file_type, original_filename, upload_status")
    .eq("comparison_id", id)
    .eq("upload_status", "uploaded");
  const legacy = files?.find((file) => file.file_type === "legacy");
  const target = files?.find((file) => file.file_type === "target");
  const snapshot = asRecord(comparison.mapping_snapshot);
  const mappings = Array.isArray(snapshot.mappings) ? (snapshot.mappings as ColumnMapping[]) : [];
  const primaryKey = asRecord(comparison.primary_key_config);
  const summary = comparison.summary as unknown as ComparisonSummary;
  const buffer = await buildComparisonWorkbook({
    name: comparison.name,
    createdAt: comparison.completed_at ?? comparison.created_at,
    legacyFilename: legacy?.original_filename ?? "Legacy file",
    targetFilename: target?.original_filename ?? "Target file",
    legacySheet: comparison.legacy_sheet_name,
    targetSheet: comparison.target_sheet_name,
    primaryKey: Array.isArray(primaryKey.sourceColumns)
      ? primaryKey.sourceColumns.filter((value): value is string => typeof value === "string")
      : [],
    summary,
    mappings,
    records: (results ?? []).map(toRecord),
  });
  const objectKey = createObjectKey({
    kind: "exports",
    userId: comparison.created_by,
    comparisonId: id,
    extension: "xlsx",
  });
  await putObject({
    objectKey,
    body: buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const admin = createAdminClient();
  const { data: saved, error: saveError } = await admin
    .from("comparison_files")
    .insert({
      comparison_id: id,
      uploaded_by: auth.profile.id,
      file_type: "export",
      upload_status: "uploaded",
      original_filename: `${comparison.name.replace(/[^\w.-]+/g, "-")}.xlsx`,
      object_key: objectKey,
      content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      file_extension: "xlsx",
      file_size_bytes: buffer.byteLength,
      uploaded_at: new Date().toISOString(),
      expires_at: addDays(new Date(), retentionPolicy().exportDays).toISOString(),
      metadata: { generated: true } as Json,
    })
    .select("id")
    .single();
  if (saveError) return jsonError(saveError.message, 400);
  const url = await generateDownloadUrl(objectKey);
  return Response.json({ url, fileId: saved.id });
}

function asRecord(value: Json): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function toRecord(row: {
  record_key: Json;
  record_key_hash: string;
  record_key_text: string;
  status: ComparisonRecord["status"];
  legacy_values: Json;
  target_values: Json;
  mismatched_columns: string[];
}): ComparisonRecord {
  return {
    recordKey: asStringRecord(row.record_key),
    recordKeyHash: row.record_key_hash,
    recordKeyText: row.record_key_text,
    status: row.status,
    legacyValues: asStringRecord(row.legacy_values),
    targetValues: asStringRecord(row.target_values),
    mismatchedColumns: row.mismatched_columns,
  };
}

function asStringRecord(value: Json): Record<string, string | null> {
  const record = asRecord(value);
  return Object.fromEntries(
    Object.entries(record).map(([key, entry]) => [key, entry == null ? null : String(entry)]),
  );
}
