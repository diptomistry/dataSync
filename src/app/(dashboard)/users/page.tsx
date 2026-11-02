import { redirect } from "next/navigation";
import { PageContainer } from "@/components/common/feedback";
import { UserManager } from "@/features/users/components/user-manager";
import { getSessionProfile } from "@/lib/auth/session";

export default async function UsersPage() {
  const { profile } = await getSessionProfile();
  if (profile?.role !== "admin") redirect("/dashboard");
  return (
    <PageContainer>
      <UserManager currentUserId={profile.id} />
    </PageContainer>
  );
}
