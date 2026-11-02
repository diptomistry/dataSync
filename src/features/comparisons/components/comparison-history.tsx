"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { PageHeader, StatusBadge } from "@/components/common/feedback";
import { DataTable, appTableFeatures } from "@/components/common/data-table";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { formatPercent } from "@/lib/utils";
import type { ComparisonRow } from "@/types/database";

const columns = createColumnHelper<typeof appTableFeatures, ComparisonRow>().columns([
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("name", {
    header: "Name",
    cell: (info) => <Link className="font-medium text-primary" href={`/comparisons/${info.row.original.id}`}>{info.getValue()}</Link>,
  }),
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("status", {
    header: "Status",
    cell: (info) => <StatusBadge status={info.getValue()} />,
  }),
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("created_at", {
    header: "Created",
    cell: (info) => new Date(info.getValue()).toLocaleString(),
  }),
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("legacy_row_count", { header: "Legacy rows" }),
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("target_row_count", { header: "Target rows" }),
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("fully_matched_count", { header: "Matched" }),
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("mismatched_count", { header: "Mismatched" }),
  createColumnHelper<typeof appTableFeatures, ComparisonRow>().accessor("match_percentage", {
    header: "Match",
    cell: (info) => formatPercent(Number(info.getValue())),
  }),
]);

export function ComparisonHistory() {
  const query = useQuery({
    queryKey: ["comparisons"],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("comparisons")
        .select("id, name, status, created_at, legacy_row_count, target_row_count, fully_matched_count, mismatched_count, missing_in_legacy_count, missing_in_target_count, mismatched_cells_count, match_percentage")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return data as ComparisonRow[];
    },
  });

  return (
    <div>
      <PageHeader
        title="Comparison history"
        description="Open a previous reconciliation to review its summary and any results that are still retained."
        actions={<Button asChild><Link href="/comparisons/new">New comparison</Link></Button>}
      />
      <DataTable
        columns={columns}
        data={query.data ?? []}
        isLoading={query.isLoading}
        error={query.error instanceof Error ? query.error.message : null}
        searchPlaceholder="Search comparisons"
        emptyTitle="No comparisons yet"
        emptyDescription="Create a comparison to see it listed here."
      />
    </div>
  );
}
