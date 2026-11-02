import { PageContainer, PageHeader } from "@/components/common/feedback";
import { AccountForm } from "@/features/auth/components/account-form";
import { integrationStatus } from "@/config/env";
import { getSessionProfile } from "@/lib/auth/session";

export default async function SettingsPage() {
  const { profile } = await getSessionProfile();
  if (!profile) return null;
  const status = profile.role === "admin" ? integrationStatus() : null;
  return (
    <PageContainer>
      <PageHeader title="Account" description="Update the name shown to other people in DataSync." />
      <AccountForm profile={profile} />
      {status ? (
        <section className="mt-8 rounded-xl border border-border bg-card p-5 text-sm">
          <h2 className="font-semibold">Integrations</h2>
          <ul className="mt-3 space-y-1 text-muted-foreground">
            <li>Supabase: {status.supabase ? "configured" : "missing"}</li>
            <li>Cloudflare R2: {status.r2 ? "configured" : "missing"}</li>
            <li>OpenAI: {status.openai ? "configured" : "rule-based mapping only"}</li>
            <li>Scheduled cleanup: {status.cron ? "configured" : "missing secret"}</li>
          </ul>
        </section>
      ) : null}
      <section className="mt-8 text-sm">
        <a className="text-primary" href="/samples/legacy-customers.xlsx">Legacy sample</a>
        {" · "}
        <a className="text-primary" href="/samples/target-clients.xlsx">Target sample</a>
        {" · "}
        <a className="text-primary" href="/samples/mapping-template.xlsx">Mapping sample</a>
      </section>
    </PageContainer>
  );
}
