export const DEFAULT_MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const DEFAULT_MAX_COMPARISON_ROWS = 20_000;
export const DEFAULT_MAX_KEY_COLUMNS = 8;
export const DEFAULT_UPLOAD_RETENTION_DAYS = 7;
export const DEFAULT_RESULTS_RETENTION_DAYS = 30;
export const DEFAULT_EXPORT_RETENTION_DAYS = 7;
export const HIGH_CONFIDENCE_THRESHOLD = 0.85;
export const SUGGESTION_THRESHOLD = 0.66;

export function maxUploadBytes(): number {
  const raw = process.env.NEXT_PUBLIC_MAX_UPLOAD_BYTES;
  const parsed = raw ? Number(raw) : DEFAULT_MAX_UPLOAD_BYTES;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_UPLOAD_BYTES;
}

export function maxComparisonRows(): number {
  const raw = process.env.NEXT_PUBLIC_MAX_COMPARISON_ROWS;
  const parsed = raw ? Number(raw) : DEFAULT_MAX_COMPARISON_ROWS;
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_MAX_COMPARISON_ROWS;
}

export function maxKeyColumns(): number {
  const raw = process.env.MAX_COMPOSITE_KEY_COLUMNS;
  const parsed = raw ? Number(raw) : DEFAULT_MAX_KEY_COLUMNS;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_KEY_COLUMNS;
}
