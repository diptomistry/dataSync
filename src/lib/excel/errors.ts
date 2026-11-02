export class FileValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileValidationError";
  }
}

export function mapWorkbookError(error: unknown): FileValidationError {
  const message = error instanceof Error ? error.message : "The workbook could not be read.";
  const normalized = message.toLowerCase();
  if (normalized.includes("password") || normalized.includes("encrypted")) {
    return new FileValidationError(
      "This workbook is password-protected. Remove the password and upload it again.",
    );
  }
  if (normalized.includes("unsupported") || normalized.includes("xls") || normalized.includes("cfb")) {
    return new FileValidationError(
      "This Excel file could not be parsed. Save it as .xlsx or export a .csv file.",
    );
  }
  return new FileValidationError("The file is invalid or malformed and could not be parsed.");
}
