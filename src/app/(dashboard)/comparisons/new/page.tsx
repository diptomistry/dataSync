import { Suspense } from "react";
import { ComparisonWizard } from "@/features/comparisons/components/comparison-wizard";
import { PageContainer } from "@/components/common/feedback";
import { PageSkeleton } from "@/components/common/page-skeleton";

export default function NewComparisonPage() {
  return (
    <PageContainer>
      <Suspense fallback={<PageSkeleton variant="form" />}>
        <ComparisonWizard />
      </Suspense>
    </PageContainer>
  );
}
