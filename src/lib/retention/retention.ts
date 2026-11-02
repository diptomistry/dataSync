import {
  DEFAULT_EXPORT_RETENTION_DAYS,
  DEFAULT_RESULTS_RETENTION_DAYS,
  DEFAULT_UPLOAD_RETENTION_DAYS,
} from "@/config/limits";

export interface RetentionPolicy {
  uploadDays: number;
  resultsDays: number;
  exportDays: number;
}

export function retentionPolicy(env: NodeJS.ProcessEnv = process.env): RetentionPolicy {
  return {
    uploadDays: positive(env.UPLOAD_RETENTION_DAYS, DEFAULT_UPLOAD_RETENTION_DAYS),
    resultsDays: positive(env.RESULTS_RETENTION_DAYS, DEFAULT_RESULTS_RETENTION_DAYS),
    exportDays: positive(env.EXPORT_RETENTION_DAYS, DEFAULT_EXPORT_RETENTION_DAYS),
  };
}

function positive(value: string | undefined, fallback: number): number {
  const parsed = value ? Number(value) : fallback;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export interface CleanupCandidateFile {
  id: string;
  objectKey: string;
  uploadStatus: string;
  expiresAt: string | null;
}

export interface CleanupCandidateComparison {
  id: string;
  resultsExpiresAt: string | null;
}

export interface CleanupPlan {
  files: CleanupCandidateFile[];
  comparisonIds: string[];
}

export function detailedResultsExpired(
  expiresAt: string | null,
  resultCount: number,
): boolean {
  if (resultCount > 0 || !expiresAt) return false;
  return Date.parse(expiresAt) <= Date.now();
}

export function planCleanup(
  now: Date,
  files: CleanupCandidateFile[],
  comparisons: CleanupCandidateComparison[],
): CleanupPlan {
  const instant = now.getTime();
  return {
    files: files.filter((file) => {
      if (file.uploadStatus !== "uploaded" || !file.expiresAt) return false;
      return new Date(file.expiresAt).getTime() <= instant;
    }),
    comparisonIds: comparisons
      .filter((comparison) => {
        if (!comparison.resultsExpiresAt) return false;
        return new Date(comparison.resultsExpiresAt).getTime() <= instant;
      })
      .map((comparison) => comparison.id),
  };
}
