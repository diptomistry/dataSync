import "server-only";
import { deleteObject } from "@/lib/cloudflare-r2/storage";
import { planCleanup } from "@/lib/retention/retention";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/services/audit";

export interface CleanupReport {
  deletedFiles: string[];
  purgedComparisons: string[];
  failures: Array<{ id: string; error: string }>;
}

export async function runRetentionCleanup(): Promise<CleanupReport> {
  const admin = createAdminClient();
  const now = new Date();
  const [{ data: files, error: fileError }, { data: comparisons, error: comparisonError }] =
    await Promise.all([
      admin
        .from("comparison_files")
        .select("id, object_key, upload_status, expires_at")
        .eq("upload_status", "uploaded")
        .not("expires_at", "is", null),
      admin
        .from("comparisons")
        .select("id, results_expires_at")
        .not("results_expires_at", "is", null),
    ]);
  if (fileError) throw new Error(fileError.message);
  if (comparisonError) throw new Error(comparisonError.message);

  const plan = planCleanup(
    now,
    (files ?? []).map((file) => ({
      id: file.id,
      objectKey: file.object_key,
      uploadStatus: file.upload_status,
      expiresAt: file.expires_at,
    })),
    (comparisons ?? []).map((comparison) => ({
      id: comparison.id,
      resultsExpiresAt: comparison.results_expires_at,
    })),
  );

  const report: CleanupReport = { deletedFiles: [], purgedComparisons: [], failures: [] };
  for (const file of plan.files) {
    try {
      await deleteObject(file.objectKey);
      const { error } = await admin
        .from("comparison_files")
        .update({
          upload_status: "deleted",
          deleted_at: now.toISOString(),
        })
        .eq("id", file.id);
      if (error) throw new Error(error.message);
      report.deletedFiles.push(file.id);
    } catch (error) {
      report.failures.push({
        id: file.id,
        error: error instanceof Error ? error.message : "Delete failed",
      });
    }
  }

  for (const comparisonId of plan.comparisonIds) {
    try {
      const { error } = await admin
        .from("comparison_results")
        .delete()
        .eq("comparison_id", comparisonId);
      if (error) throw new Error(error.message);
      report.purgedComparisons.push(comparisonId);
    } catch (error) {
      report.failures.push({
        id: comparisonId,
        error: error instanceof Error ? error.message : "Result purge failed",
      });
    }
  }

  await writeAuditLog({
    action: report.failures.length > 0 ? "retention.cleanup_partial" : "retention.cleanup_completed",
    entityType: "retention",
    metadata: {
      deletedFiles: report.deletedFiles.length,
      purgedComparisons: report.purgedComparisons.length,
      failures: report.failures,
    },
  });
  return report;
}
