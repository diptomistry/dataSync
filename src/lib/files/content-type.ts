export function contentTypeForExtension(extension: string): string {
  if (extension === "csv") return "text/csv";
  if (extension === "xls") return "application/vnd.ms-excel";
  return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
}
