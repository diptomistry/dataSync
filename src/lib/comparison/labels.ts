import type { RecordStatus } from "@/types/domain";

export const RECORD_STATUS_LABELS: Record<RecordStatus, string> = {
  fully_matched: "Fully matched",
  mismatched: "Mismatched",
  missing_in_legacy: "Missing in Legacy",
  missing_in_target: "Missing in Target",
};

export const ISSUE_STATUSES: RecordStatus[] = [
  "mismatched",
  "missing_in_legacy",
  "missing_in_target",
];
