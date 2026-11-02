import { redirect } from "next/navigation";
import { PageContainer } from "@/components/common/feedback";
import { AuditLogTable } from "@/features/audit-logs/components/audit-log-table";
import { getSessionProfile } from "@/lib/auth/session";

export default async function AuditLogsPage() {
  const { profile } = await getSessionProfile();
  if (profile?.role !== "admin") redirect("/dashboard");
  return (
    <PageContainer>
      <AuditLogTable />
    </PageContainer>
  );
}
