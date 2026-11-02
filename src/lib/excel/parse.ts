import Papa from "papaparse";
import { FileValidationError, mapWorkbookError } from "@/lib/excel/errors";
import { matrixToSheet } from "@/lib/excel/table";
import type { ParsedSheet } from "@/types/domain";

const SUPPORTED_EXTENSIONS = new Set(["xlsx", "xls", "csv"]);

export function fileExtension(filename: string): string {
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  return extension;
}

export function assertSupportedUpload(filename: string, size: number, maxBytes: number): void {
  const extension = fileExtension(filename);
  if (!SUPPORTED_EXTENSIONS.has(extension)) {
    throw new FileValidationError("Unsupported file format. Upload a .xlsx, .xls, or .csv file.");
  }
  if (size <= 0) throw new FileValidationError("The file is empty.");
  if (size > maxBytes) {
    throw new FileValidationError("The file is larger than the configured upload limit.");
  }
}

function cellToString(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    const day = String(value.getUTCDate()).padStart(2, "0");
    const hours = value.getUTCHours();
    const minutes = value.getUTCMinutes();
    const seconds = value.getUTCSeconds();
    if (hours === 0 && minutes === 0 && seconds === 0) return `${year}-${month}-${day}`;
    return value.toISOString();
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "object") {
    const record = value as {
      richText?: Array<{ text?: string }>;
      text?: string;
      result?: unknown;
      hyperlink?: string;
    };
    if (Array.isArray(record.richText)) {
      const text = record.richText.map((part) => part.text ?? "").join("");
      return text === "" ? null : text;
    }
    if (typeof record.text === "string") return record.text === "" ? null : record.text;
    if ("result" in record) return cellToString(record.result);
  }
  const text = String(value);
  return text === "" ? null : text;
}

interface WorksheetLike {
  name: string;
  eachRow: (
    options: { includeEmpty: boolean },
    iterator: (row: { values: unknown }, rowNumber: number) => void,
  ) => void;
}

interface WorkbookLike {
  xlsx: { load: (data: ArrayBuffer) => Promise<unknown> };
  worksheets: WorksheetLike[];
}

async function loadExcelJs(): Promise<{ Workbook: new () => WorkbookLike }> {
  if (typeof window === "undefined") {
    const excel = await import("exceljs");
    return { Workbook: excel.Workbook as unknown as new () => WorkbookLike };
  }
  const excel = (await import("exceljs/dist/exceljs.min.js")) as {
    Workbook?: new () => WorkbookLike;
    default?: { Workbook: new () => WorkbookLike };
  };
  const Workbook = excel.Workbook ?? excel.default?.Workbook;
  if (!Workbook) throw new FileValidationError("Excel parser failed to load in the browser.");
  return { Workbook };
}

export async function parseWorkbook(data: ArrayBuffer): Promise<ParsedSheet[]> {
  try {
    const { Workbook } = await loadExcelJs();
    const workbook = new Workbook();
    await workbook.xlsx.load(data);
    if (workbook.worksheets.length === 0) {
      throw new FileValidationError("The workbook does not contain any worksheets.");
    }
    return workbook.worksheets.map((worksheet) => {
      const matrix: Array<Array<string | null>> = [];
      worksheet.eachRow({ includeEmpty: true }, (row) => {
        const values = Array.isArray(row.values) ? row.values : [];
        const cells = values.slice(1).map((value) => cellToString(value));
        matrix.push(cells);
      });
      return matrixToSheet(worksheet.name, matrix);
    });
  } catch (error) {
    if (error instanceof FileValidationError) throw error;
    throw mapWorkbookError(error);
  }
}

export function parseCsv(text: string, name = "CSV"): ParsedSheet[] {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false });
  const fatal = parsed.errors.filter((error) => error.type === "Quotes" || error.type === "Delimiter");
  if (fatal.length > 0 && parsed.data.length === 0) {
    throw new FileValidationError("The CSV file is malformed and could not be parsed.");
  }
  const matrix = parsed.data.map((row) =>
    row.map((cell) => {
      if (cell == null) return null;
      return cell === "" ? null : cell;
    }),
  );
  return [matrixToSheet(name, matrix)];
}

export async function parseSpreadsheet(
  filename: string,
  data: ArrayBuffer,
): Promise<ParsedSheet[]> {
  const extension = fileExtension(filename);
  if (extension === "csv") {
    const text = new TextDecoder().decode(data);
    return parseCsv(text, filename);
  }
  if (extension === "xls") {
    throw new FileValidationError(
      "Legacy .xls workbooks are not parsed directly. Save the file as .xlsx or .csv and upload it again.",
    );
  }
  return parseWorkbook(data);
}
