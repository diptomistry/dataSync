"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import { PageContainer, PageHeader, StatCard, StatusBadge } from "@/components/common/feedback";
import { DataTable, appTableFeatures } from "@/components/common/data-table";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RECORD_STATUS_LABELS } from "@/lib/comparison/labels";
import { requestJson } from "@/lib/client/http";
import { createClient } from "@/lib/supabase/client";
import { displayValue, formatPercent } from "@/lib/utils";
import type { ComparisonFileRow, ComparisonResultRow, ComparisonRow } from "@/types/database";
import type { Json } from "@/types/database";

const helper = createColumnHelper<typeof appTableFeatures, ComparisonResultRow>();
const columns = helper.columns([
  helper.accessor("record_key_text", { header: "Primary key" }),
  helper.accessor("status", { header: "Status", cell: (info) => <StatusBadge status={info.getValue()} /> }),
  helper.display({
    id: "values",
    header: "Values",
    cell: (info) => <ValuePreview row={info.row.original} />,
  }),
]);

export function ComparisonDetail({
  comparison,
  files,
  resultCount,
  expired,
}: {
  comparison: ComparisonRow;
  files: Pick<ComparisonFileRow, "id" | "file_type" | "original_filename" | "upload_status" | "expires_at">[];
  resultCount: number;
  expired: boolean;
}) {
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState("all");
  const pageSize = 25;
  const legacy = files.find((file) => file.file_type === "legacy" && file.upload_status === "uploaded");
  const target = files.find((file) => file.file_type === "target" && file.upload_status === "uploaded");
  const exportFile = files.find((file) => file.file_type === "export" && file.upload_status === "uploaded");
  const query = useQuery({
    queryKey: ["comparison-results", comparison.id, page, tab],
    enabled: !expired && comparison.status === "completed",
    queryFn: async () => {
      const supabase = createClient();
      let request = supabase
        .from("comparison_results")
        .select("*", { count: "exact" })
        .eq("comparison_id", comparison.id);
      if (tab === "issues") {
        request = request.in("status", ["mismatched", "missing_in_legacy", "missing_in_target"]);
      } else if (tab !== "all") {
        request = request.eq("status", tab as ComparisonResultRow["status"]);
      }
      const { data, error, count } = await request
        .order("record_key_text", { ascending: true })
        .range(page * pageSize, page * pageSize + pageSize - 1);
      if (error) throw new Error(error.message);
      return { rows: data ?? [], count: count ?? 0 };
    },
  });

  async function download(fileId: string) {
    const result = await requestJson<{ url: string }>(`/api/files/${fileId}`);
    window.location.href = result.url;
  }

  async function exportReport() {
    try {
      const result = await requestJson<{ url: string }>(`/api/comparisons/${comparison.id}/export`, { method: "POST" });
      window.location.href = result.url;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed.");
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title={comparison.name}
        description={`${legacy?.original_filename ?? "Legacy file"} compared with ${target?.original_filename ?? "target file"}.`}
        actions={
          <>
            <StatusBadge status={comparison.status} />
            {comparison.status === "completed" && !expired ? <Button onClick={exportReport}>Export Excel</Button> : null}
            {exportFile ? <Button variant="outline" onClick={() => download(exportFile.id)}>Download saved export</Button> : null}
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Legacy rows" value={comparison.legacy_row_count} />
        <StatCard label="Target rows" value={comparison.target_row_count} />
        <StatCard label="Fully matched" value={comparison.fully_matched_count} />
        <StatCard label="Match" value={formatPercent(Number(comparison.match_percentage))} />
      </div>
      {comparison.status !== "completed" ? (
        <p className="text-sm text-muted-foreground">This comparison is still a draft. Continue it from New Comparison after the files are available in storage.</p>
      ) : expired ? (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
          Detailed comparison rows and generated files are removed after their retention window. The summary above is permanent and cannot reconstruct the expired cells.
        </div>
      ) : (
        <Tabs value={tab} onValueChange={(value) => { setTab(value); setPage(0); }}>
          <TabsList>
            <TabsTrigger value="all">All matches and unmatched</TabsTrigger>
            <TabsTrigger value="issues">Only unmatched values</TabsTrigger>
            <TabsTrigger value="mismatched">Value mismatches</TabsTrigger>
            <TabsTrigger value="missing_in_legacy">Missing in Legacy</TabsTrigger>
            <TabsTrigger value="missing_in_target">Missing in Target</TabsTrigger>
          </TabsList>
          <TabsContent value={tab}>
            <DataTable
              columns={columns}
              data={query.data?.rows ?? []}
              isLoading={query.isLoading || query.isFetching}
              error={query.error instanceof Error ? query.error.message : null}
              manualPagination
              pageIndex={page}
              pageSize={pageSize}
              pageCount={Math.ceil((query.data?.count ?? resultCount) / pageSize)}
              onPageChange={setPage}
              renderExpanded={(row) => <ValuePreview row={row} detailed />}
              emptyTitle="No records in this view"
              emptyDescription="Fully matched records are hidden on the unmatched tabs."
            />
          </TabsContent>
        </Tabs>
      )}
    </PageContainer>
  );
}

function ValuePreview({ row, detailed = false }: { row: ComparisonResultRow; detailed?: boolean }) {
  const legacy = record(row.legacy_values);
  const target = record(row.target_values);
  const allKeys = [...new Set([...Object.keys(legacy), ...Object.keys(target)])];
  const mismatchSet = new Set(row.mismatched_columns);
  // Collapsed rows must surface the fields that actually differ. Matching
  // columns like FIRST_NAME used to fill the preview and hide the real gaps.
  const keys = detailed
    ? allKeys
    : [
        ...row.mismatched_columns.filter((key) => allKeys.includes(key)),
        ...allKeys.filter((key) => !mismatchSet.has(key)),
      ].slice(0, Math.max(3, row.mismatched_columns.length));
  return (
    <div className={detailed ? "grid gap-2 md:grid-cols-2" : "max-w-xl space-y-1"}>
      {keys.map((key) => {
        const mismatch = mismatchSet.has(key);
        return (
          <div key={key} className={mismatch ? "rounded bg-destructive/10 px-2 py-1 text-destructive" : ""}>
            <span className="text-muted-foreground">{key}: </span>
            {displayValue(legacy[key])} → {displayValue(target[key])}
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">{RECORD_STATUS_LABELS[row.status]}</p>
    </div>
  );
}

function record(value: Json): Record<string, string | null> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, entry == null ? null : String(entry)]));
}
