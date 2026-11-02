import { notFound } from "next/navigation";
import { ComparisonDetail } from "@/features/comparisons/components/comparison-detail";
import { detailedResultsExpired } from "@/lib/retention/retention";
import { createClient } from "@/lib/supabase/server";

export default async function ComparisonDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: comparison } = await supabase.from("comparisons").select("*").eq("id", id).maybeSingle();
  if (!comparison) notFound();
  const { count } = await supabase
    .from("comparison_results")
    .select("id", { count: "exact", head: true })
    .eq("comparison_id", id);
  const { data: files } = await supabase
    .from("comparison_files")
    .select("id, file_type, original_filename, upload_status, expires_at")
    .eq("comparison_id", id);
  const expired = detailedResultsExpired(comparison.results_expires_at, count ?? 0);
  return (
    <ComparisonDetail
      comparison={comparison}
      files={files ?? []}
      resultCount={count ?? 0}
      expired={expired}
    />
  );
}
