import { sha256 } from "@/lib/comparison/sha256";

const SEPARATOR = "\u001f";

export function encodeCompositeKey(parts: Array<string | null>): string {
  return parts
    .map((part) => {
      if (part == null) return "\u0000";
      return part
        .replaceAll("\\", "\\\\")
        .replaceAll("\u0000", "\\0")
        .replaceAll(SEPARATOR, "\\x1f");
    })
    .join(SEPARATOR);
}

export function hashCompositeKey(parts: Array<string | null>): string {
  return sha256(encodeCompositeKey(parts));
}

export function displayCompositeKey(parts: Array<string | null>): string {
  return parts.map((part) => (part == null || part === "" ? "(empty)" : part)).join(" | ");
}
