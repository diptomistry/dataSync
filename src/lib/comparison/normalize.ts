import type { NormalizationConfig } from "@/types/domain";

function canonicalizeNumber(value: string): string | null {
  const grouped = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;
  const plain = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
  if (!grouped.test(value) && !plain.test(value)) return null;
  const numeric = Number(value.replaceAll(",", ""));
  if (!Number.isFinite(numeric)) return null;
  return String(numeric);
}

function canonicalizeDate(value: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[t\s].*)?$/i.exec(value);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const match = iso
    ? { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) }
    : us
      ? { year: Number(us[3]), month: Number(us[1]), day: Number(us[2]) }
      : null;
  if (!match) return null;
  const parsed = new Date(Date.UTC(match.year, match.month - 1, match.day));
  if (
    parsed.getUTCFullYear() !== match.year ||
    parsed.getUTCMonth() !== match.month - 1 ||
    parsed.getUTCDate() !== match.day
  ) {
    return null;
  }
  const month = String(match.month).padStart(2, "0");
  const day = String(match.day).padStart(2, "0");
  return `${match.year}-${month}-${day}`;
}

export function normalizeValue(
  value: string | null | undefined,
  options: NormalizationConfig,
): string | null {
  if (value == null) return null;
  let next = String(value);
  if (options.trimWhitespace) next = next.trim();
  if (next === "") return options.treatEmptyAsNull ? null : "";
  if (options.numericNormalization) {
    const numeric = canonicalizeNumber(next);
    if (numeric != null) return numeric;
  }
  if (options.dateNormalization) {
    const date = canonicalizeDate(next);
    if (date != null) return date;
  }
  if (options.caseInsensitive) next = next.toLocaleLowerCase();
  return next;
}
