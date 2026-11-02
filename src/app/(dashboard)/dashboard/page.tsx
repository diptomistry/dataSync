import Link from "next/link";
import { PageContainer, PageHeader, StatCard } from "@/components/common/feedback";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/common/feedback";
import { getSessionProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPercent } from "@/lib/utils";

export default async function DashboardPage() {
  const { profile } = await getSessionProfile();
  const supabase = await createClient();
  const [{ data: totals }, { data: recent }, { data: mappings }] = await Promise.all([
    supabase.rpc("dashboard_comparison_totals"),
    supabase.from("comparisons").select("id, name, status, created_at, match_percentage").order("created_at", { ascending: false }).limit(5),
    supabase.from("mapping_configs").select("id, name, is_shared, updated_at").order("updated_at", { ascending: false }).limit(5),
  ]);
  const summary = (totals && typeof totals === "object" ? totals : {}) as Record<string, number>;
  let userCount = 0;
  let activeUsers = 0;
  if (profile?.role === "admin") {
    const [{ count: users }, { count: active }] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("status", "active"),
    ]);
    userCount = users ?? 0;
    activeUsers = active ?? 0;
  }

  return (
    <PageContainer>
      <PageHeader
        title={profile?.role === "admin" ? "Organization dashboard" : "Dashboard"}
        description="Reconciliation activity from your saved comparisons."
        actions={<Button asChild><Link href="/comparisons/new">New comparison</Link></Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Comparisons" value={summary.comparisons ?? 0} />
        <StatCard label="Fully matched" value={summary.fully_matched ?? 0} />
        <StatCard label="Mismatched records" value={summary.mismatched ?? 0} />
        <StatCard label="Mismatched cells" value={summary.mismatched_cells ?? 0} />
        {profile?.role === "admin" ? <StatCard label="Users" value={userCount} /> : null}
        {profile?.role === "admin" ? <StatCard label="Active users" value={activeUsers} /> : null}
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">Recent comparisons</h2>
          <ul className="mt-3 divide-y divide-border">
            {(recent ?? []).length === 0 ? <li className="py-6 text-sm text-muted-foreground">No comparisons yet.</li> : null}
            {(recent ?? []).map((comparison) => (
              <li key={comparison.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <Link href={`/comparisons/${comparison.id}`} className="font-medium hover:text-primary">{comparison.name}</Link>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">{formatPercent(Number(comparison.match_percentage))}</span>
                  <StatusBadge status={comparison.status} />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">Recently used mappings</h2>
          <ul className="mt-3 divide-y divide-border">
            {(mappings ?? []).length === 0 ? <li className="py-6 text-sm text-muted-foreground">No saved mappings yet.</li> : null}
            {(mappings ?? []).map((mapping) => (
              <li key={mapping.id} className="flex items-center justify-between py-3 text-sm">
                <span>{mapping.name}</span>
                <span className="text-muted-foreground">{mapping.is_shared ? "Shared" : "Personal"}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageContainer>
  );
}
