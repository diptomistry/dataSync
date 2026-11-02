import { describe, expect, it } from "vitest";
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
