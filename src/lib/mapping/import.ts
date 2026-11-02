import type { ColumnMapping, DataRow } from "@/types/domain";

const SOURCE_HEADERS = ["source", "source column", "source_column", "legacy", "legacy column"];
const TARGET_HEADERS = ["target", "target column", "target_column"];

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

export interface ImportedMappings {
  mappings: ColumnMapping[];
  errors: string[];
}

export function importMappingsFromRows(
  headers: string[],
  rows: DataRow[],
  sourceHeaders: string[],
  targetHeaders: string[],
): ImportedMappings {
  const normalized = new Map(headers.map((header) => [headerKey(header), header]));
  const sourceHeader = SOURCE_HEADERS.map((name) => normalized.get(name)).find(Boolean);
  const targetHeader = TARGET_HEADERS.map((name) => normalized.get(name)).find(Boolean);
  if (!sourceHeader || !targetHeader) {
    return {
      mappings: [],
      errors: [
        "Mapping file must include source and target columns. Use headers such as source_column and target_column.",
      ],
    };
  }

  const errors: string[] = [];
  const seen = new Set<string>();
  const mappings: ColumnMapping[] = [];
  rows.forEach((row, index) => {
    const source = row[sourceHeader]?.trim() ?? "";
    const target = row[targetHeader]?.trim() ?? "";
    if (!source && !target) return;
    const rowNumber = index + 2;
    if (!source || !target) {
      errors.push(`Row ${rowNumber} is missing a source or target column.`);
      return;
    }
    if (seen.has(source)) {
      errors.push(`Row ${rowNumber} duplicates the source column "${source}".`);
      return;
    }
    if (!sourceHeaders.includes(source)) {
      errors.push(`Row ${rowNumber} source column "${source}" is not in the legacy file.`);
      return;
    }
    if (!targetHeaders.includes(target)) {
      errors.push(`Row ${rowNumber} target column "${target}" is not in the target file.`);
      return;
    }
    seen.add(source);
    mappings.push({
      source,
      target,
      confidence: 1,
      reason: "Imported from a mapping file.",
      status: "confirmed",
      origin: "imported",
    });
  });
  return { mappings, errors };
}
