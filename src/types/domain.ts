export const RECORD_STATUSES = [
  "fully_matched",
  "mismatched",
  "missing_in_legacy",
  "missing_in_target",
] as const;

export type RecordStatus = (typeof RECORD_STATUSES)[number];

export const MAPPING_STATUSES = [
  "suggested",
  "confirmed",
  "ignored",
  "manual",
  "rejected",
] as const;

export type MappingStatus = (typeof MAPPING_STATUSES)[number];

export type MappingOrigin = "rule" | "openai" | "imported" | "user";

export interface ColumnMapping {
  source: string;
  target: string | null;
  confidence: number;
  reason: string;
  status: MappingStatus;
  origin: MappingOrigin;
}

export interface NormalizationConfig {
  trimWhitespace: boolean;
  caseInsensitive: boolean;
  numericNormalization: boolean;
  dateNormalization: boolean;
  treatEmptyAsNull: boolean;
}

export type DuplicateStrategy = "block" | "keep_first";

export interface PrimaryKeyConfig {
  sourceColumns: string[];
  targetColumns: string[];
  duplicateStrategy: DuplicateStrategy;
}

export interface DataRow {
  [column: string]: string | null;
}

export interface ParsedSheet {
  name: string;
  headers: string[];
  rows: DataRow[];
  emptyRowCount: number;
  rawRowCount: number;
}

export interface MappingSuggestion {
  source: string;
  target: string;
  confidence: number;
  reason: string;
  origin: "rule" | "openai";
}

export interface MappingInput {
  sourceHeaders: string[];
  targetHeaders: string[];
}

export interface ColumnMappingProvider {
  readonly name: string;
  suggestMappings(input: MappingInput): Promise<MappingSuggestion[]>;
}

export const defaultNormalization: NormalizationConfig = {
  trimWhitespace: true,
  caseInsensitive: false,
  numericNormalization: true,
  dateNormalization: true,
  treatEmptyAsNull: true,
};

export function isConfirmedMapping(
  mapping: ColumnMapping,
): mapping is ColumnMapping & { target: string } {
  return (
    (mapping.status === "confirmed" || mapping.status === "manual") &&
    Boolean(mapping.target)
  );
}
