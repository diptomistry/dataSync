import { describe, expect, it } from "vitest";
import { detailedResultsExpired, planCleanup } from "@/lib/retention/retention";

describe("retention cleanup plan", () => {
  it("selects expired uploads and detailed results without repeating successful deletions", () => {
    const now = new Date("2026-11-02T00:00:00.000Z");
    const plan = planCleanup(
      now,
      [
        {
          id: "file-old",
          objectKey: "uploads/user/comparison/file.xlsx",
          uploadStatus: "uploaded",
          expiresAt: "2026-10-01T00:00:00.000Z",
        },
        {
          id: "file-live",
          objectKey: "uploads/user/comparison/live.xlsx",
          uploadStatus: "uploaded",
          expiresAt: "2026-12-01T00:00:00.000Z",
        },
        {
          id: "file-deleted",
          objectKey: "uploads/user/comparison/gone.xlsx",
          uploadStatus: "deleted",
          expiresAt: "2026-10-01T00:00:00.000Z",
        },
      ],
      [
        { id: "old", resultsExpiresAt: "2026-10-01T00:00:00.000Z" },
        { id: "current", resultsExpiresAt: "2026-12-01T00:00:00.000Z" },
        { id: "permanent", resultsExpiresAt: null },
      ],
    );
    expect(plan.files.map((file) => file.id)).toEqual(["file-old"]);
    expect(plan.comparisonIds).toEqual(["old"]);

    const secondPass = planCleanup(
      now,
      plan.files.map((file) => ({ ...file, uploadStatus: "deleted" })),
      [{ id: "old", resultsExpiresAt: null }],
    );
    expect(secondPass.files).toEqual([]);
    expect(secondPass.comparisonIds).toEqual([]);
  });

  it("keeps summaries when detailed rows are already gone", () => {
    expect(detailedResultsExpired("2000-01-01T00:00:00.000Z", 0)).toBe(true);
    expect(detailedResultsExpired("2999-01-01T00:00:00.000Z", 0)).toBe(false);
    expect(detailedResultsExpired("2000-01-01T00:00:00.000Z", 3)).toBe(false);
  });
});
