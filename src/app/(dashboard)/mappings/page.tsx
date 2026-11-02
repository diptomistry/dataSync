import { PageContainer } from "@/components/common/feedback";
import { MappingLibrary } from "@/features/mappings/components/mapping-library";
import { getSessionProfile } from "@/lib/auth/session";

export default async function MappingsPage() {
  const { profile } = await getSessionProfile();
  if (!profile) return null;
  return (
    <PageContainer>
      <MappingLibrary isAdmin={profile.role === "admin"} userId={profile.id} />
    </PageContainer>
  );
}
