import {
  displayCompositeKey,
  hashCompositeKey,
} from "@/lib/comparison/keys";
import { normalizeValue } from "@/lib/comparison/normalize";
import type {
  ColumnMapping,
  DataRow,
  DuplicateStrategy,
  NormalizationConfig,
  RecordStatus,
} from "@/types/domain";
import { isConfirmedMapping } from "@/types/domain";

export interface KeyIssue {
  side: "legacy" | "target";
  type: "duplicate" | "missing_key";
  count: number;
  examples: string[];
}

export interface ComparisonSummary {
  legacyRowCount: number;
  targetRowCount: number;
  fullyMatchedCount: number;
  mismatchedCount: number;
  missingInLegacyCount: number;
  missingInTargetCount: number;
  mismatchedCellsCount: number;
  matchPercentage: number;
  duplicateKeysLegacy: number;
  duplicateKeysTarget: number;
  missingKeyValuesLegacy: number;
  missingKeyValuesTarget: number;
  duplicateStrategy: DuplicateStrategy;
}

export interface ComparisonRecord {
  recordKey: Record<string, string | null>;
  recordKeyHash: string;
  recordKeyText: string;
  status: RecordStatus;
  legacyValues: Record<string, string | null>;
  targetValues: Record<string, string | null>;
  mismatchedColumns: string[];
}

export interface ComparisonInput {
  legacyRows: DataRow[];
  targetRows: DataRow[];
  mappings: ColumnMapping[];
  sourceKeyColumns: string[];
  normalization: NormalizationConfig;
  duplicateStrategy: DuplicateStrategy;
  acknowledgeDuplicates?: boolean;
  acknowledgeMissingKeys?: boolean;
}

export type ComparisonOutput =
  | { ok: true; records: ComparisonRecord[]; summary: ComparisonSummary }
  | { ok: false; issues: KeyIssue[] };

interface IndexedRow {
  row: DataRow;
  hash: string;
  key: Record<string, string | null>;
  keyText: string;
}

interface IndexResult {
  rows: IndexedRow[];
  duplicateKeyCount: number;
  missingKeyCount: number;
  duplicateExamples: string[];
}

function countDataRows(rows: DataRow[]): number {
  return rows.filter((row) => Object.values(row).some((value) => value != null && value !== "")).length;
}

function indexRows(
  rows: DataRow[],
  keyColumns: string[],
  normalization: NormalizationConfig,
  strategy: DuplicateStrategy,
): IndexResult {
  const seen = new Map<string, number>();
  const indexed: IndexedRow[] = [];
  let missingKeyCount = 0;

  rows.forEach((row) => {
    const originalParts = keyColumns.map((column) => row[column] ?? null);
    const normalizedParts = originalParts.map((value) => normalizeValue(value, normalization));
    if (normalizedParts.every((value) => value == null)) {
      if (Object.values(row).some((value) => value != null && value !== "")) {
        missingKeyCount += 1;
      }
      return;
    }
    const hash = hashCompositeKey(normalizedParts);
    const occurrences = (seen.get(hash) ?? 0) + 1;
    seen.set(hash, occurrences);
    if (occurrences > 1 && strategy === "keep_first") return;
    const key: Record<string, string | null> = {};
    keyColumns.forEach((column, index) => {
      key[column] = originalParts[index] ?? null;
    });
    indexed.push({
      row,
      hash,
      key,
      keyText: displayCompositeKey(originalParts),
    });
  });

  const duplicateKeys = [...seen.entries()].filter(([, count]) => count > 1);
  return {
    rows: indexed,
    duplicateKeyCount: duplicateKeys.length,
    missingKeyCount,
    duplicateExamples: duplicateKeys.slice(0, 5).map(([hash, count]) => {
      const sample = indexed.find((row) => row.hash === hash);
      return `${sample?.keyText ?? hash} (${count})`;
    }),
  };
}

function project(
  row: DataRow | null,
  mappings: Array<ColumnMapping & { target: string }>,
  side: "legacy" | "target",
): Record<string, string | null> {
  const values: Record<string, string | null> = {};
  mappings.forEach((mapping) => {
    const column = side === "legacy" ? mapping.source : mapping.target;
    values[mapping.source] = row ? (row[column] ?? null) : null;
  });
  return values;
}

export function compareDatasets(input: ComparisonInput): ComparisonOutput {
  const mappings = input.mappings.filter(isConfirmedMapping);
  if (mappings.length === 0) {
    return {
      ok: false,
      issues: [
        {
          side: "legacy",
          type: "missing_key",
          count: 0,
          examples: ["Confirm at least one column mapping before comparing."],
        },
      ],
    };
  }
  if (input.sourceKeyColumns.length === 0) {
    return {
      ok: false,
      issues: [
        {
          side: "legacy",
          type: "missing_key",
          count: 0,
          examples: ["Select at least one primary-key column."],
        },
      ],
    };
  }

  const missingKeyMappings = input.sourceKeyColumns.filter(
    (source) => !mappings.some((mapping) => mapping.source === source),
  );
  if (missingKeyMappings.length > 0) {
    return {
      ok: false,
      issues: [
        {
          side: "legacy",
          type: "missing_key",
          count: missingKeyMappings.length,
          examples: missingKeyMappings.map(
            (column) => `Confirm a target column for primary key "${column}".`,
          ),
        },
      ],
    };
  }
  const targetKeyColumns = input.sourceKeyColumns.map((source) => {
    const mapping = mappings.find((item) => item.source === source);
    return mapping?.target ?? source;
  });

  const legacy = indexRows(
    input.legacyRows,
    input.sourceKeyColumns,
    input.normalization,
    input.duplicateStrategy,
  );
  const target = indexRows(
    input.targetRows,
    targetKeyColumns,
    input.normalization,
    input.duplicateStrategy,
  );

  const issues: KeyIssue[] = [];
  if (legacy.duplicateKeyCount > 0 && !(input.duplicateStrategy === "keep_first" && input.acknowledgeDuplicates)) {
    issues.push({
      side: "legacy",
      type: "duplicate",
      count: legacy.duplicateKeyCount,
      examples: legacy.duplicateExamples,
    });
  }
  if (target.duplicateKeyCount > 0 && !(input.duplicateStrategy === "keep_first" && input.acknowledgeDuplicates)) {
    issues.push({
      side: "target",
      type: "duplicate",
      count: target.duplicateKeyCount,
      examples: target.duplicateExamples,
    });
  }
  if (legacy.missingKeyCount > 0 && !input.acknowledgeMissingKeys) {
    issues.push({
      side: "legacy",
      type: "missing_key",
      count: legacy.missingKeyCount,
      examples: [`${legacy.missingKeyCount} legacy row(s) have an empty primary key.`],
    });
  }
  if (target.missingKeyCount > 0 && !input.acknowledgeMissingKeys) {
    issues.push({
      side: "target",
      type: "missing_key",
      count: target.missingKeyCount,
      examples: [`${target.missingKeyCount} target row(s) have an empty primary key.`],
    });
  }
  if (issues.length > 0) return { ok: false, issues };

  const targetByHash = new Map(target.rows.map((row) => [row.hash, row]));
  const legacyHashes = new Set(legacy.rows.map((row) => row.hash));
  const records: ComparisonRecord[] = [];

  legacy.rows.forEach((legacyRow) => {
    const targetRow = targetByHash.get(legacyRow.hash);
    if (!targetRow) {
      records.push({
        recordKey: legacyRow.key,
        recordKeyHash: legacyRow.hash,
        recordKeyText: legacyRow.keyText,
        status: "missing_in_target",
        legacyValues: project(legacyRow.row, mappings, "legacy"),
        targetValues: project(null, mappings, "target"),
        mismatchedColumns: [],
      });
      return;
    }
    const legacyValues = project(legacyRow.row, mappings, "legacy");
    const targetValues = project(targetRow.row, mappings, "target");
    const mismatchedColumns = mappings
      .filter((mapping) => {
        return (
          normalizeValue(legacyValues[mapping.source], input.normalization) !==
          normalizeValue(targetValues[mapping.source], input.normalization)
        );
      })
      .map((mapping) => mapping.source);
    records.push({
      recordKey: legacyRow.key,
      recordKeyHash: legacyRow.hash,
      recordKeyText: legacyRow.keyText,
      status: mismatchedColumns.length === 0 ? "fully_matched" : "mismatched",
      legacyValues,
      targetValues,
      mismatchedColumns,
    });
  });

  target.rows.forEach((targetRow) => {
    if (legacyHashes.has(targetRow.hash)) return;
    const key: Record<string, string | null> = {};
    input.sourceKeyColumns.forEach((source, index) => {
      const targetColumn = targetKeyColumns[index];
      key[source] = targetColumn ? (targetRow.row[targetColumn] ?? null) : null;
    });
    records.push({
      recordKey: key,
      recordKeyHash: targetRow.hash,
      recordKeyText: targetRow.keyText,
      status: "missing_in_legacy",
      legacyValues: project(null, mappings, "legacy"),
      targetValues: project(targetRow.row, mappings, "target"),
      mismatchedColumns: [],
    });
  });

  records.sort((left, right) => left.recordKeyText.localeCompare(right.recordKeyText));

  const fullyMatchedCount = records.filter((record) => record.status === "fully_matched").length;
  const mismatchedCount = records.filter((record) => record.status === "mismatched").length;
  const missingInLegacyCount = records.filter((record) => record.status === "missing_in_legacy").length;
  const missingInTargetCount = records.filter((record) => record.status === "missing_in_target").length;
  const mismatchedCellsCount = records.reduce(
    (total, record) => total + record.mismatchedColumns.length,
    0,
  );
  const total = records.length;
  const matchPercentage = total === 0 ? 0 : Number(((fullyMatchedCount / total) * 100).toFixed(4));

  return {
    ok: true,
    records,
    summary: {
      legacyRowCount: countDataRows(input.legacyRows),
      targetRowCount: countDataRows(input.targetRows),
      fullyMatchedCount,
      mismatchedCount,
      missingInLegacyCount,
      missingInTargetCount,
      mismatchedCellsCount,
      matchPercentage,
      duplicateKeysLegacy: legacy.duplicateKeyCount,
      duplicateKeysTarget: target.duplicateKeyCount,
      missingKeyValuesLegacy: legacy.missingKeyCount,
      missingKeyValuesTarget: target.missingKeyCount,
      duplicateStrategy: input.duplicateStrategy,
    },
  };
}

export function analyzeKeyDuplicates(
  rows: DataRow[],
  keyColumns: string[],
  normalization: NormalizationConfig,
): { duplicateKeyCount: number; examples: string[] } {
  const indexed = indexRows(rows, keyColumns, normalization, "block");
  return {
    duplicateKeyCount: indexed.duplicateKeyCount,
    examples: indexed.duplicateExamples,
  };
}
