import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/config/public-env";
import { getSessionProfile } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await cookies();
  if (!isSupabaseConfigured()) redirect("/login");
  const { userId, profile } = await getSessionProfile();
  if (!userId) redirect("/login");
  if (!profile || profile.status !== "active") redirect("/account-inactive");
  redirect("/dashboard");
}
