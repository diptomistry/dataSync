import {
  defaultNormalization,
  type ColumnMapping,
  type DuplicateStrategy,
  type MappingOrigin,
  type MappingStatus,
  type NormalizationConfig,
} from "@/types/domain";

export interface SavedMappingPayload {
  id: string;
  name: string;
  mappings: unknown;
  primaryKeyConfig: unknown;
  normalizationConfig: unknown;
}

export interface AppliedSavedMapping {
  mappingConfigId: string;
  mappings: ColumnMapping[];
  keyColumns: string[];
  duplicateStrategy: DuplicateStrategy;
  normalization: NormalizationConfig;
  warnings: string[];
}

const MAPPING_STATUSES = new Set([
  "suggested",
  "confirmed",
  "ignored",
  "manual",
  "rejected",
]);

const MAPPING_ORIGINS = new Set(["rule", "openai", "imported", "user"]);

export function applySavedMapping(
  sourceHeaders: string[],
  targetHeaders: string[],
  saved: SavedMappingPayload,
): AppliedSavedMapping {
  const warnings: string[] = [];
  const sourceSet = new Set(sourceHeaders);
  const targetSet = new Set(targetHeaders);
  const bySource = new Map<string, ColumnMapping>();

  asArray(saved.mappings).forEach((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      warnings.push(`Saved mapping row ${index + 1} is invalid and was skipped.`);
      return;
    }
    const record = entry as Record<string, unknown>;
    const source = asString(record.source);
    if (!source) {
      warnings.push(`Saved mapping row ${index + 1} is missing a source column.`);
      return;
    }
    if (!sourceSet.has(source)) {
      warnings.push(`Saved source column "${source}" is not in the legacy file.`);
      return;
    }

    const rawTarget = asString(record.target);
    const target = rawTarget && targetSet.has(rawTarget) ? rawTarget : null;
    if (rawTarget && !target) {
      warnings.push(
        `Saved target column "${rawTarget}" for "${source}" is not in the target file.`,
      );
    }

    let status = asMappingStatus(record.status) ?? (target ? "confirmed" : "ignored");
    if (!target && (status === "confirmed" || status === "manual")) {
      status = "ignored";
    }

    bySource.set(source, {
      source,
      target,
      confidence: asConfidence(record.confidence) ?? (target ? 1 : 0),
      reason:
        asString(record.reason) ||
        (target
          ? `Loaded from saved mapping "${saved.name}".`
          : `Saved mapping "${saved.name}" could not resolve a target column.`),
      status,
      origin: asMappingOrigin(record.origin) ?? "imported",
    });
  });

  const mappings = sourceHeaders.map((source) => {
    const existing = bySource.get(source);
    if (existing) return existing;
    return {
      source,
      target: null,
      confidence: 0,
      reason: `No entry in saved mapping "${saved.name}".`,
      status: "suggested" as const,
      origin: "imported" as const,
    };
  });

  const primary = asRecord(saved.primaryKeyConfig) ?? {};
  const savedKeys = asStringArray(primary.sourceColumns);
  const keyColumns = savedKeys.filter((column) => sourceSet.has(column));
  savedKeys
    .filter((column) => !sourceSet.has(column))
    .forEach((column) => {
      warnings.push(`Saved primary-key column "${column}" is not in the legacy file.`);
    });

  const duplicateStrategy =
    primary.duplicateStrategy === "keep_first" ? "keep_first" : "block";

  return {
    mappingConfigId: saved.id,
    mappings,
    keyColumns: keyColumns.length > 0 ? keyColumns : sourceHeaders[0] ? [sourceHeaders[0]] : [],
    duplicateStrategy,
    normalization: mergeNormalization(saved.normalizationConfig),
    warnings,
  };
}

function mergeNormalization(value: unknown): NormalizationConfig {
  const record = asRecord(value) ?? {};
  return {
    trimWhitespace:
      typeof record.trimWhitespace === "boolean"
        ? record.trimWhitespace
        : defaultNormalization.trimWhitespace,
    caseInsensitive:
      typeof record.caseInsensitive === "boolean"
        ? record.caseInsensitive
        : defaultNormalization.caseInsensitive,
    numericNormalization:
      typeof record.numericNormalization === "boolean"
        ? record.numericNormalization
        : defaultNormalization.numericNormalization,
    dateNormalization:
      typeof record.dateNormalization === "boolean"
        ? record.dateNormalization
        : defaultNormalization.dateNormalization,
    treatEmptyAsNull:
      typeof record.treatEmptyAsNull === "boolean"
        ? record.treatEmptyAsNull
        : defaultNormalization.treatEmptyAsNull,
  };
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => asString(entry))
    .filter((entry): entry is string => Boolean(entry));
}

function asConfidence(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < 0) return null;
  if (value > 1 && value <= 100) return value / 100;
  if (value > 100) return null;
  return value;
}

function asMappingStatus(value: unknown): MappingStatus | null {
  return typeof value === "string" && MAPPING_STATUSES.has(value)
    ? (value as MappingStatus)
    : null;
}

function asMappingOrigin(value: unknown): MappingOrigin | null {
  return typeof value === "string" && MAPPING_ORIGINS.has(value)
    ? (value as MappingOrigin)
    : null;
}
