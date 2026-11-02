"use client";

import { useQuery } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { DataTable, appTableFeatures } from "@/components/common/data-table";
import { PageHeader } from "@/components/common/feedback";
import { createClient } from "@/lib/supabase/client";
import type { AuditLogRow } from "@/types/database";

const helper = createColumnHelper<typeof appTableFeatures, AuditLogRow>();
const columns = helper.columns([
  helper.accessor("created_at", { header: "When", cell: (info) => new Date(info.getValue()).toLocaleString() }),
  helper.accessor("action", { header: "Action" }),
  helper.accessor("entity_type", { header: "Entity", cell: (info) => info.getValue() || "—" }),
  helper.accessor("actor_id", { header: "Actor", cell: (info) => info.getValue() || "System" }),
]);

export function AuditLogTable() {
  const query = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw new Error(error.message);
      return data;
    },
  });
  return (
    <div>
      <PageHeader title="Audit logs" description="Administrative actions and retention activity." />
      <DataTable columns={columns} data={query.data ?? []} isLoading={query.isLoading} error={query.error instanceof Error ? query.error.message : null} searchPlaceholder="Search actions" emptyTitle="No audit events" />
    </div>
  );
}
