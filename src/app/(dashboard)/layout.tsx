import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
import { AppShell } from "@/components/layout/app-shell";
import { isSupabaseConfigured } from "@/config/public-env";
import { getSessionProfile } from "@/lib/auth/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) redirect("/login");
  const { userId, profile } = await getSessionProfile();
  if (!userId) redirect("/login");
  if (!profile || profile.status !== "active") redirect("/account-inactive");
  return <AppShell profile={profile}>{children}</AppShell>;
}
