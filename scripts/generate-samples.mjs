import { mkdir, writeFile } from "node:fs/promises";
import ExcelJS from "exceljs";

const legacyRows = [
  ["customer_id", "first_name", "last_name", "email_address", "phone_number", "registration_date", "status"],
  ["1001", "Ava", "Rahman", "ava@example.com", "555-0101", "2024-01-15", "Active"],
  ["1002", "Noah", "Khan", "noah@example.com", "555-0102", "2024-02-02", "Active"],
  ["1003", "Mia", "Chowdhury", "mia.old@example.com", "555-0103", "2023-11-20", "Active"],
  ["1004", "Leo", "Ahmed", "leo@example.com", "555-0104", "2024-03-01", "Pending"],
  ["1005", "Nina", "Das", "nina@example.com", "", "2024-04-12", "Active"],
  ["1006", "Omar", "Ali", "omar@example.com", "555-0106", "2024-05-01", "Active"],
  ["1007", "Duplicate", "Key", "dup1@example.com", "555-0107", "2024-06-01", "Active"],
  ["1007", "Duplicate", "Key", "dup2@example.com", "555-0199", "2024-06-02", "Inactive"],
  ["", "", "", "", "", "", ""],
  ["1008", "Priya", "Sen", "priya@example.com", "555-0108", "2024-07-08", "Active"],
];

const targetRows = [
  ["Client ID", "First Name", "Last Name", "Email", "Contact Number", "Registration Date", "Account Status"],
  ["1001", " Ava ", "Rahman", "ava@example.com", "555-0101", "2024-01-15", "Active"],
  ["1002", "Noah", "Khan", "noah@example.com", "555-0102", "02/02/2024", "Active"],
  ["1003", "Mia", "Chowdhury", "mia.new@example.com", "555-0103", "2023-11-20", "Active"],
  ["1004", "Leo", "Ahmed", "leo@example.com", "555-0104", "2024-03-01", "Suspended"],
  ["1005", "Nina", "Das", "nina@example.com", "", "2024-04-12", "Active"],
  ["1008", "Priya", "Sen", "priya@example.com", "555-0108", "2024-07-08", "Active"],
  ["1009", "Sara", "Islam", "sara@example.com", "555-0109", "2024-08-01", "Active"],
];

const mappingRows = [
  ["source_column", "target_column"],
  ["customer_id", "Client ID"],
  ["first_name", "First Name"],
  ["last_name", "Last Name"],
  ["email_address", "Email"],
  ["phone_number", "Contact Number"],
  ["registration_date", "Registration Date"],
  ["status", "Account Status"],
];

function csv(rows) {
  return rows.map((row) => row.map((cell) => (String(cell).includes(",") ? `"${cell}"` : cell)).join(",")).join("\n");
}

function workbook(sheets) {
  const book = new ExcelJS.Workbook();
  sheets.forEach(([name, rows]) => {
    const sheet = book.addWorksheet(name);
    rows.forEach((row) => sheet.addRow(row));
  });
  return book;
}

await mkdir("public/samples", { recursive: true });
await workbook([
  ["Customers", legacyRows],
  ["Notes", [["comment"], ["This worksheet should not be selected for the main demo."]]],
]).xlsx.writeFile("public/samples/legacy-customers.xlsx");
await workbook([
  ["Clients", targetRows],
  ["Archive", [["Client ID", "First Name"], ["1999", "Archived"]]],
]).xlsx.writeFile("public/samples/target-clients.xlsx");
await workbook([["Mappings", mappingRows]]).xlsx.writeFile("public/samples/mapping-template.xlsx");
await writeFile("public/samples/legacy-customers.csv", `${csv(legacyRows.filter((row) => row.some(Boolean)))}\n`);
await writeFile("public/samples/target-clients.csv", `${csv(targetRows)}\n`);
console.log("Sample files written to public/samples");
