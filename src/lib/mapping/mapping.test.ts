import { describe, expect, it } from "vitest";
import { applySavedMapping } from "@/lib/mapping/apply-saved";
import { importMappingsFromRows } from "@/lib/mapping/import";
import { suggestMappingsWithProviders } from "@/lib/mapping/merge";
import { suggestRuleMappings } from "@/lib/mapping/rule-based";
import { parseAiMappingResponse } from "@/lib/openai/schema";
import type { ColumnMappingProvider } from "@/types/domain";

const source = ["customer_id", "first_name", "last_name", "email_address", "phone_number"];
const target = ["Client ID", "First Name", "Last Name", "Email", "Contact Number"];

describe("rule-based mapping", () => {
  it("suggests the expected business columns without an API key", () => {
    const suggestions = suggestRuleMappings(source, target);
    const mapped = Object.fromEntries(
      suggestions.map((suggestion) => [suggestion.source, suggestion.target]),
    );
    expect(mapped).toEqual({
      customer_id: "Client ID",
      first_name: "First Name",
      last_name: "Last Name",
      email_address: "Email",
      phone_number: "Contact Number",
    });
    expect(suggestions.every((suggestion) => suggestion.confidence >= 0.85)).toBe(true);
  });

  it("matches headers that differ only by case without calling OpenAI", async () => {
    const rules: ColumnMappingProvider = {
      name: "rules",
      async suggestMappings(input) {
        return suggestRuleMappings(input.sourceHeaders, input.targetHeaders);
      },
    };
    const openai: ColumnMappingProvider = {
      name: "openai",
      async suggestMappings() {
        throw new Error("OpenAI should not be called for a lowercase match.");
      },
    };
    const result = await suggestMappingsWithProviders(["city"], ["City"], [rules, openai]);
    expect(result.provider).toBe("rules");
    expect(result.warning).toBeUndefined();
    expect(result.suggestions).toEqual([
      expect.objectContaining({
        source: "city",
        target: "City",
        origin: "rule",
        reason: "Headers match after lowercasing.",
      }),
    ]);
  });
});

describe("saved mapping application", () => {
  it("applies matching columns and warns about missing ones", () => {
    const applied = applySavedMapping(
      ["customer_id", "first_name", "extra"],
      ["Client ID", "First Name"],
      {
        id: "11111111-1111-1111-1111-111111111111",
        name: "Customer map",
        mappings: [
          {
            source: "customer_id",
            target: "Client ID",
            status: "confirmed",
            confidence: 1,
            reason: "saved",
            origin: "user",
          },
          {
            source: "first_name",
            target: "Given Name",
            status: "confirmed",
            confidence: 1,
            reason: "saved",
            origin: "user",
          },
          {
            source: "gone",
            target: "First Name",
            status: "confirmed",
            confidence: 1,
            reason: "saved",
            origin: "user",
          },
        ],
        primaryKeyConfig: {
          sourceColumns: ["customer_id", "missing_key"],
          duplicateStrategy: "keep_first",
        },
        normalizationConfig: { caseInsensitive: true },
      },
    );

    expect(applied.mappingConfigId).toBe("11111111-1111-1111-1111-111111111111");
    expect(applied.keyColumns).toEqual(["customer_id"]);
    expect(applied.duplicateStrategy).toBe("keep_first");
    expect(applied.normalization.caseInsensitive).toBe(true);
    expect(applied.mappings.find((item) => item.source === "customer_id")).toMatchObject({
      target: "Client ID",
      status: "confirmed",
    });
    expect(applied.mappings.find((item) => item.source === "first_name")).toMatchObject({
      target: null,
      status: "ignored",
    });
    expect(applied.mappings.find((item) => item.source === "extra")).toMatchObject({
      target: null,
      status: "suggested",
    });
    expect(applied.warnings.some((warning) => warning.includes("Given Name"))).toBe(true);
    expect(applied.warnings.some((warning) => warning.includes("gone"))).toBe(true);
    expect(applied.warnings.some((warning) => warning.includes("missing_key"))).toBe(true);
  });
});

describe("mapping import", () => {
  it("accepts a valid mapping file and rejects duplicates and unknown columns", () => {
    const valid = importMappingsFromRows(
      ["source_column", "target_column"],
      [{ source_column: "customer_id", target_column: "Client ID" }],
      source,
      target,
    );
    expect(valid.errors).toEqual([]);
    expect(valid.mappings[0]?.status).toBe("confirmed");

    const invalid = importMappingsFromRows(
      ["source_column", "target_column"],
      [
        { source_column: "customer_id", target_column: "Client ID" },
        { source_column: "customer_id", target_column: "Email" },
        { source_column: "missing", target_column: "Email" },
      ],
      source,
      target,
    );
    expect(invalid.errors.length).toBeGreaterThan(0);
    expect(invalid.mappings).toHaveLength(1);
  });
});

describe("AI response validation and fallback", () => {
  it("rejects invalid confidence and unknown columns", () => {
    expect(() =>
      parseAiMappingResponse(
        { mappings: [{ source: "customer_id", target: "Client ID", confidence: 150, reason: "bad" }] },
        source,
        target,
      ),
    ).toThrow(/confidence/i);
    expect(() =>
      parseAiMappingResponse(
        { mappings: [{ source: "nope", target: "Client ID", confidence: 0.9, reason: "bad" }] },
        source,
        target,
      ),
    ).toThrow(/does not exist/i);
  });

  it("accepts a percentage confidence and falls back when the provider fails", async () => {
    const parsed = parseAiMappingResponse(
      {
        mappings: [
          { source: "customer_id", target: "Client ID", confidence: 98, reason: "identifier" },
        ],
      },
      source,
      target,
    );
    expect(parsed[0]?.confidence).toBe(0.98);

    const failing: ColumnMappingProvider = {
      name: "openai",
      async suggestMappings() {
        throw new Error("rate limited");
      },
    };
    const rules: ColumnMappingProvider = {
      name: "rules",
      async suggestMappings() {
        return suggestRuleMappings(source, target);
      },
    };
    const result = await suggestMappingsWithProviders(source, target, [rules, failing]);
    expect(result.provider).toBe("rules");
    expect(result.warning).toMatch(/unavailable/i);
    expect(result.suggestions.length).toBeGreaterThan(0);
  });
});
