import type { DataRow, ParsedSheet } from "@/types/domain";
import { FileValidationError } from "@/lib/excel/errors";

function uniqueHeaders(headers: Array<string | null>): string[] {
  const seen = new Map<string, number>();
  return headers.map((header, index) => {
    const base = header?.trim() || `Column ${index + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

export function matrixToSheet(name: string, matrix: Array<Array<string | null>>): ParsedSheet {
  const headerIndex = matrix.findIndex((row) => row.some((cell) => cell != null && cell.trim() !== ""));
  if (headerIndex < 0) {
    throw new FileValidationError(`"${name}" has no header row.`);
  }
  const headers = uniqueHeaders(matrix[headerIndex] ?? []);
  if (headers.length === 0) {
    throw new FileValidationError(`"${name}" is missing column headers.`);
  }
  let emptyRowCount = 0;
  const rows: DataRow[] = [];
  matrix.slice(headerIndex + 1).forEach((cells) => {
    const row: DataRow = {};
    let hasValue = false;
    headers.forEach((header, index) => {
      const value = cells[index] ?? null;
      row[header] = value;
      if (value != null && value !== "") hasValue = true;
    });
    if (!hasValue) {
      emptyRowCount += 1;
      return;
    }
    rows.push(row);
  });
  return {
    name,
    headers,
    rows,
    emptyRowCount,
    rawRowCount: matrix.length,
  };
}

export function sheetStatistics(sheet: ParsedSheet) {
  return {
    rowCount: sheet.rows.length,
    columnCount: sheet.headers.length,
    emptyRowCount: sheet.emptyRowCount,
    headers: sheet.headers,
  };
}
