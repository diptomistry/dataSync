import { describe, expect, it } from "vitest";
import { compareDatasets } from "@/lib/comparison/engine";
import { encodeCompositeKey, hashCompositeKey } from "@/lib/comparison/keys";
import { normalizeValue } from "@/lib/comparison/normalize";
import { sha256 } from "@/lib/comparison/sha256";
import { defaultNormalization, type ColumnMapping } from "@/types/domain";

const mapping = (
  source: string,
  target: string,
  status: ColumnMapping["status"] = "confirmed",
): ColumnMapping => ({
  source,
  target,
  confidence: 1,
  reason: "test",
  status,
  origin: "user",
});

describe("sha256 and composite keys", () => {
  it("matches the known SHA-256 vector for abc", () => {
    expect(sha256("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("encodes composite keys without separator collisions", () => {
    const left = hashCompositeKey(["a\u001fb", "c"]);
    const right = hashCompositeKey(["a", "b\u001fc"]);
    expect(left).not.toBe(right);
    expect(encodeCompositeKey(["a", "b"])).toContain("\u001f");
  });
});

describe("normalization", () => {
  it("trims, canonicalizes numbers and dates, and treats empty values as null", () => {
    const options = { ...defaultNormalization, caseInsensitive: true };
    expect(normalizeValue("  Ava  ", options)).toBe("ava");
    expect(normalizeValue("1,000.50", options)).toBe("1000.5");
    expect(normalizeValue("007", options)).toBe("007");
    expect(normalizeValue("02/02/2024", options)).toBe("2024-02-02");
    expect(normalizeValue("   ", options)).toBeNull();
    expect(normalizeValue(null, options)).toBeNull();
  });
});

describe("comparison engine", () => {
  const mappings = [
    mapping("customer_id", "Client ID"),
    mapping("email_address", "Email"),
    mapping("status", "Account Status"),
  ];

  it("classifies matches, mismatches, and missing records", () => {
    const result = compareDatasets({
      legacyRows: [
        { customer_id: "1001", email_address: "ava@example.com", status: "Active" },
        { customer_id: "1003", email_address: "mia.old@example.com", status: "Active" },
        { customer_id: "1006", email_address: "omar@example.com", status: "Active" },
      ],
      targetRows: [
        { "Client ID": "1001", Email: "ava@example.com", "Account Status": "Active" },
        { "Client ID": "1003", Email: "mia.new@example.com", "Account Status": "Active" },
        { "Client ID": "1009", Email: "sara@example.com", "Account Status": "Active" },
      ],
      mappings,
      sourceKeyColumns: ["customer_id"],
      normalization: defaultNormalization,
      duplicateStrategy: "block",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.fullyMatchedCount).toBe(1);
    expect(result.summary.mismatchedCount).toBe(1);
    expect(result.summary.missingInTargetCount).toBe(1);
    expect(result.summary.missingInLegacyCount).toBe(1);
    expect(result.summary.mismatchedCellsCount).toBe(1);
    expect(result.summary.matchPercentage).toBe(25);
    const mismatch = result.records.find((record) => record.recordKeyText === "1003");
    expect(mismatch?.status).toBe("mismatched");
    expect(mismatch?.mismatchedColumns).toEqual(["email_address"]);
    expect(mismatch?.legacyValues.email_address).toBe("mia.old@example.com");
    expect(mismatch?.targetValues.email_address).toBe("mia.new@example.com");
  });

  it("matches composite keys and normalized values without changing stored originals", () => {
    const result = compareDatasets({
      legacyRows: [
        { first_name: "Ava", last_name: "Rahman", email_address: " Ava@Example.com " },
      ],
      targetRows: [
        { "First Name": "Ava", "Last Name": "Rahman", Email: "ava@example.com" },
      ],
      mappings: [
        mapping("first_name", "First Name"),
        mapping("last_name", "Last Name"),
        mapping("email_address", "Email"),
      ],
      sourceKeyColumns: ["first_name", "last_name"],
      normalization: { ...defaultNormalization, caseInsensitive: true },
      duplicateStrategy: "block",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.records[0]?.status).toBe("fully_matched");
    expect(result.records[0]?.legacyValues.email_address).toBe(" Ava@Example.com ");
  });

  it("blocks duplicate keys until keep-first is explicitly acknowledged", () => {
    const rows = {
      legacyRows: [
        { customer_id: "1007", email_address: "one@example.com", status: "Active" },
        { customer_id: "1007", email_address: "two@example.com", status: "Inactive" },
      ],
      targetRows: [
        { "Client ID": "1007", Email: "one@example.com", "Account Status": "Active" },
      ],
      mappings,
      sourceKeyColumns: ["customer_id"],
      normalization: defaultNormalization,
    };
    const blocked = compareDatasets({ ...rows, duplicateStrategy: "block" });
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.issues[0]?.type).toBe("duplicate");
    expect(blocked.issues[0]?.count).toBe(1);

    const kept = compareDatasets({
      ...rows,
      duplicateStrategy: "keep_first",
      acknowledgeDuplicates: true,
    });
    expect(kept.ok).toBe(true);
    if (!kept.ok) return;
    expect(kept.records).toHaveLength(1);
    expect(kept.records[0]?.legacyValues.email_address).toBe("one@example.com");
    expect(kept.summary.duplicateKeysLegacy).toBe(1);
  });

  it("is deterministic", () => {
    const input = {
      legacyRows: [
        { customer_id: "2", email_address: "b@example.com", status: "Active" },
        { customer_id: "1", email_address: "a@example.com", status: "Active" },
      ],
      targetRows: [
        { "Client ID": "1", Email: "a@example.com", "Account Status": "Active" },
        { "Client ID": "2", Email: "b@example.com", "Account Status": "Active" },
      ],
      mappings,
      sourceKeyColumns: ["customer_id"],
      normalization: defaultNormalization,
      duplicateStrategy: "block" as const,
    };
    const first = compareDatasets(input);
    const second = compareDatasets(input);
    expect(second).toEqual(first);
  });
});
