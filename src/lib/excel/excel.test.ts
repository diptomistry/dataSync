import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { compareDatasets } from "@/lib/comparison/engine";
import { buildComparisonWorkbook } from "@/lib/excel/export";
import { parseCsv, parseWorkbook } from "@/lib/excel/parse";
import { analyzeKeyDuplicates } from "@/lib/comparison/engine";
import { defaultNormalization, type ColumnMapping } from "@/types/domain";

const mapping = (source: string, target: string): ColumnMapping => ({
  source,
  target,
  confidence: 1,
  reason: "test",
  status: "confirmed",
  origin: "user",
});

describe("spreadsheet parsing", () => {
  it("reads multiple worksheets, headers, and empty rows", async () => {
    const workbook = new ExcelJS.Workbook();
    const customers = workbook.addWorksheet("Customers");
    customers.addRow(["customer_id", "email_address"]);
    customers.addRow(["1001", "ava@example.com"]);
    customers.addRow(["", ""]);
    customers.addRow(["1001", "dup@example.com"]);
    workbook.addWorksheet("Notes").addRow(["comment"]);
    const buffer = await workbook.xlsx.writeBuffer();
    const sheets = await parseWorkbook(buffer as ArrayBuffer);
    expect(sheets.map((sheet) => sheet.name)).toEqual(["Customers", "Notes"]);
    expect(sheets[0]?.headers).toEqual(["customer_id", "email_address"]);
    expect(sheets[0]?.rows).toHaveLength(2);
    expect(sheets[0]?.emptyRowCount).toBe(1);
    const duplicates = analyzeKeyDuplicates(
      sheets[0]?.rows ?? [],
      ["customer_id"],
      defaultNormalization,
    );
    expect(duplicates.duplicateKeyCount).toBe(1);
  });

  it("parses CSV and rejects a headerless sheet", () => {
    const [sheet] = parseCsv("customer_id,email_address\n1001,ava@example.com\n");
    expect(sheet?.rows[0]?.customer_id).toBe("1001");
    expect(() => parseCsv("\n\n")).toThrow(/header/i);
  });
});

describe("excel export", () => {
  it("builds summary, detail, and unmatched sheets with mismatch formatting", async () => {
    const compared = compareDatasets({
      legacyRows: [
        { customer_id: "1001", email_address: "old@example.com" },
        { customer_id: "1002", email_address: "only-legacy@example.com" },
      ],
      targetRows: [
        { "Client ID": "1001", Email: "new@example.com" },
        { "Client ID": "1009", Email: "only-target@example.com" },
      ],
      mappings: [mapping("customer_id", "Client ID"), mapping("email_address", "Email")],
      sourceKeyColumns: ["customer_id"],
      normalization: defaultNormalization,
      duplicateStrategy: "block",
    });
    expect(compared.ok).toBe(true);
    if (!compared.ok) return;
    const buffer = await buildComparisonWorkbook({
      name: "Sample",
      createdAt: "2026-11-02T00:00:00.000Z",
      legacyFilename: "legacy.xlsx",
      targetFilename: "target.xlsx",
      legacySheet: "Customers",
      targetSheet: "Clients",
      primaryKey: ["customer_id"],
      summary: compared.summary,
      mappings: [mapping("customer_id", "Client ID"), mapping("email_address", "Email")],
      records: compared.records,
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Summary",
      "Detailed Comparison",
      "Value Mismatches",
      "Missing in Legacy",
      "Missing in Target",
    ]);
    const detailed = workbook.getWorksheet("Detailed Comparison");
    expect(detailed?.views[0]?.state).toBe("frozen");
    expect(detailed?.autoFilter).toBeTruthy();
    const mismatchRow = detailed?.getRow(2);
    const emailCell = mismatchRow?.getCell(5);
    expect(emailCell?.fill).toMatchObject({
      fgColor: { argb: "FFFECACA" },
    });
  });
});
