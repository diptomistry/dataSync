"use client";

import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable, appTableFeatures } from "@/components/common/data-table";
import { PageHeader } from "@/components/common/feedback";
import { Button } from "@/components/ui/button";
import { requestJson } from "@/lib/client/http";
import { createClient } from "@/lib/supabase/client";
import type { MappingConfigRow } from "@/types/database";

const helper = createColumnHelper<typeof appTableFeatures, MappingConfigRow>();

export function MappingLibrary({ isAdmin, userId }: { isAdmin: boolean; userId: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["mappings"],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("mapping_configs").select("*").order("updated_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data;
    },
  });

  async function duplicate(mapping: MappingConfigRow) {
    await requestJson("/api/mappings", {
      method: "POST",
      body: JSON.stringify({
        name: `${mapping.name} copy`,
        isShared: false,
        sourceHeaders: mapping.source_headers,
        targetHeaders: mapping.target_headers,
        mappings: mapping.mappings,
        primaryKeyConfig: mapping.primary_key_config,
        normalizationConfig: mapping.normalization_config,
      }),
    });
    await queryClient.invalidateQueries({ queryKey: ["mappings"] });
  }

  async function remove(id: string) {
    await requestJson(`/api/mappings/${id}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["mappings"] });
  }

  const columns = helper.columns([
    helper.accessor("name", { header: "Name" }),
    helper.accessor("is_shared", { header: "Visibility", cell: (info) => (info.getValue() ? "Shared" : "Personal") }),
    helper.accessor("updated_at", { header: "Updated", cell: (info) => new Date(info.getValue()).toLocaleString() }),
    helper.display({
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const canManage = isAdmin || row.original.owner_id === userId;
        const hasColumns = Array.isArray(row.original.mappings) && row.original.mappings.length > 0;
        return (
          <div className="flex gap-2">
            {hasColumns ? (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/comparisons/new?mapping=${row.original.id}`}>Use in comparison</Link>
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => duplicate(row.original)}>Duplicate</Button>
            {canManage ? (
              <ConfirmDialog
                title="Delete mapping"
                description="Saved mappings stay available until you delete them."
                confirmLabel="Delete"
                destructive
                onConfirm={() => remove(row.original.id)}
                trigger={<Button size="sm" variant="outline">Delete</Button>}
              />
            ) : null}
          </div>
        );
      },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title="Mapping library"
        description="Save mappings from a comparison, then reuse them on New Comparison with Use a saved mapping. Personal mappings belong to you. Shared mappings are available to every active user."
      />
      <DataTable
        columns={columns}
        data={query.data ?? []}
        isLoading={query.isLoading}
        error={query.error instanceof Error ? query.error.message : null}
        searchPlaceholder="Search mappings"
        emptyTitle="No mappings saved"
        emptyDescription="Confirm columns in a comparison and click Save mapping. That mapping will appear here and in the New Comparison dropdown."
      />
    </div>
  );
}
