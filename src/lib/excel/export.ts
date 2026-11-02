import ExcelJS from "exceljs";
import { RECORD_STATUS_LABELS } from "@/lib/comparison/labels";
import type { ComparisonRecord, ComparisonSummary } from "@/lib/comparison/engine";
import type { ColumnMapping } from "@/types/domain";
import { isConfirmedMapping } from "@/types/domain";

export interface ComparisonExportInput {
  name: string;
  createdAt: string;
  legacyFilename: string;
  targetFilename: string;
  legacySheet: string | null;
  targetSheet: string | null;
  primaryKey: string[];
  summary: ComparisonSummary;
  mappings: ColumnMapping[];
  records: ComparisonRecord[];
}

const HEADER_FILL = "FF4F46E5";
const MISMATCH_FILL = "FFFECACA";
const MISSING_FILL = "FFFEF3C7";
const WHITE = "FFFFFFFF";

function styleHeader(worksheet: ExcelJS.Worksheet) {
  const header = worksheet.getRow(1);
  header.font = { bold: true, color: { argb: WHITE } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  header.alignment = { vertical: "middle" };
  header.height = 22;
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: worksheet.columnCount },
  };
  worksheet.columns.forEach((column) => {
    const headerText = String(column.header ?? "");
    column.width = Math.min(42, Math.max(16, headerText.length + 4));
  });
}

function addKeyValueSheet(workbook: ExcelJS.Workbook, input: ComparisonExportInput) {
  const sheet = workbook.addWorksheet("Summary");
  sheet.columns = [
    { header: "Field", key: "field", width: 36 },
    { header: "Value", key: "value", width: 48 },
  ];
  const rows: Array<[string, string | number]> = [
    ["Comparison name", input.name],
    ["Comparison date", input.createdAt],
    ["Legacy file", input.legacyFilename],
    ["Target file", input.targetFilename],
    ["Legacy worksheet", input.legacySheet ?? "—"],
    ["Target worksheet", input.targetSheet ?? "—"],
    ["Primary key", input.primaryKey.join(" + ")],
    ["Legacy records", input.summary.legacyRowCount],
    ["Target records", input.summary.targetRowCount],
    ["Fully matched", input.summary.fullyMatchedCount],
    ["Mismatched", input.summary.mismatchedCount],
    ["Missing in Legacy", input.summary.missingInLegacyCount],
    ["Missing in Target", input.summary.missingInTargetCount],
    ["Mismatched cells", input.summary.mismatchedCellsCount],
    ["Match percentage", input.summary.matchPercentage],
    ["Duplicate strategy", input.summary.duplicateStrategy],
  ];
  rows.forEach((row) => sheet.addRow({ field: row[0], value: row[1] }));
  styleHeader(sheet);
}

function addRecordSheet(
  workbook: ExcelJS.Workbook,
  title: string,
  mappings: Array<ColumnMapping & { target: string }>,
  records: ComparisonRecord[],
) {
  const sheet = workbook.addWorksheet(title);
  const columns: ExcelJS.Column[] = [
    { header: "Primary key", key: "key" },
    { header: "Status", key: "status" },
  ] as ExcelJS.Column[];
  mappings.forEach((mapping) => {
    columns.push({ header: `Legacy: ${mapping.source}`, key: `legacy:${mapping.source}` } as ExcelJS.Column);
    columns.push({ header: `Target: ${mapping.target}`, key: `target:${mapping.source}` } as ExcelJS.Column);
  });
  sheet.columns = columns;
  records.forEach((record) => {
    const rowData: Record<string, string | number | null> = {
      key: record.recordKeyText,
      status: RECORD_STATUS_LABELS[record.status],
    };
    mappings.forEach((mapping) => {
      rowData[`legacy:${mapping.source}`] = record.legacyValues[mapping.source] ?? null;
      rowData[`target:${mapping.source}`] = record.targetValues[mapping.source] ?? null;
    });
    const row = sheet.addRow(rowData);
    if (record.status === "missing_in_legacy" || record.status === "missing_in_target") {
      row.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: MISSING_FILL } };
      });
    }
    record.mismatchedColumns.forEach((column) => {
      const legacyCell = row.getCell(`legacy:${column}`);
      const targetCell = row.getCell(`target:${column}`);
      [legacyCell, targetCell].forEach((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: MISMATCH_FILL } };
        cell.font = { color: { argb: "FF991B1B" } };
      });
    });
  });
  styleHeader(sheet);
}

export async function buildComparisonWorkbook(input: ComparisonExportInput): Promise<Buffer> {
  const mappings = input.mappings.filter(isConfirmedMapping);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "DataSync";
  workbook.created = new Date(input.createdAt);
  addKeyValueSheet(workbook, input);
  addRecordSheet(workbook, "Detailed Comparison", mappings, input.records);
  addRecordSheet(
    workbook,
    "Value Mismatches",
    mappings,
    input.records.filter((record) => record.status === "mismatched"),
  );
  addRecordSheet(
    workbook,
    "Missing in Legacy",
    mappings,
    input.records.filter((record) => record.status === "missing_in_legacy"),
  );
  addRecordSheet(
    workbook,
    "Missing in Target",
    mappings,
    input.records.filter((record) => record.status === "missing_in_target"),
  );
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
