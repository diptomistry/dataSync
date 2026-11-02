import { normalizeHeader } from "@/lib/mapping/headers";
import type { ColumnMapping, MappingSuggestion } from "@/types/domain";

export function isCaseInsensitiveHeaderMatch(source: string, target: string): boolean {
  const left = normalizeHeader(source);
  const right = normalizeHeader(target);
  return left.length > 0 && left === right;
}

export interface SuggestMappingsResult {
  suggestions: MappingSuggestion[];
  provider: "rules" | "openai" | "mixed";
  warning?: string;
}

export function mergeSuggestions(
  sourceHeaders: string[],
  targetHeaders: string[],
  ruleSuggestions: MappingSuggestion[],
  aiSuggestions: MappingSuggestion[] | null,
): SuggestMappingsResult {
  const targetSet = new Set(targetHeaders);
  const validAi = (aiSuggestions ?? []).filter(
    (suggestion) =>
      sourceHeaders.includes(suggestion.source) && targetSet.has(suggestion.target),
  );
  const bySource = new Map<string, MappingSuggestion>();
  ruleSuggestions.forEach((suggestion) => bySource.set(suggestion.source, suggestion));
  validAi.forEach((suggestion) => {
    const existing = bySource.get(suggestion.source);
    if (existing && isCaseInsensitiveHeaderMatch(existing.source, existing.target)) return;
    if (!existing || suggestion.confidence >= existing.confidence) {
      bySource.set(suggestion.source, { ...suggestion, origin: "openai" });
    }
  });
  const usedTargets = new Set<string>();
  const suggestions = sourceHeaders.flatMap((source) => {
    const suggestion = bySource.get(source);
    if (!suggestion || usedTargets.has(suggestion.target)) return [];
    usedTargets.add(suggestion.target);
    return [suggestion];
  });
  const usedAi = suggestions.some((suggestion) => suggestion.origin === "openai");
  const usedRules = suggestions.some((suggestion) => suggestion.origin === "rule");
  return {
    suggestions,
    provider: usedAi && usedRules ? "mixed" : usedAi ? "openai" : "rules",
  };
}

export function mappingsFromSuggestions(suggestions: MappingSuggestion[]): ColumnMapping[] {
  return suggestions.map((suggestion) => ({
    source: suggestion.source,
    target: suggestion.target,
    confidence: suggestion.confidence,
    reason: suggestion.reason,
    status: "suggested",
    origin: suggestion.origin,
  }));
}

export async function suggestMappingsWithProviders(
  sourceHeaders: string[],
  targetHeaders: string[],
  providers: Array<{
    name: string;
    suggestMappings: (
      input: { sourceHeaders: string[]; targetHeaders: string[] },
    ) => Promise<MappingSuggestion[]>;
  }>,
): Promise<SuggestMappingsResult> {
  const ruleProvider = providers.find((provider) => provider.name === "rules");
  const aiProvider = providers.find((provider) => provider.name === "openai");
  const rules = ruleProvider
    ? await ruleProvider.suggestMappings({ sourceHeaders, targetHeaders })
    : [];
  const lockedSources = new Set(
    rules
      .filter((suggestion) => isCaseInsensitiveHeaderMatch(suggestion.source, suggestion.target))
      .map((suggestion) => suggestion.source),
  );
  const lockedTargets = new Set(
    rules
      .filter((suggestion) => lockedSources.has(suggestion.source))
      .map((suggestion) => suggestion.target),
  );
  const remainingSources = sourceHeaders.filter((header) => !lockedSources.has(header));
  const remainingTargets = targetHeaders.filter((header) => !lockedTargets.has(header));
  if (!aiProvider || remainingSources.length === 0 || remainingTargets.length === 0) {
    return { suggestions: rules, provider: "rules" };
  }
  try {
    const ai = await aiProvider.suggestMappings({
      sourceHeaders: remainingSources,
      targetHeaders: remainingTargets,
    });
    return mergeSuggestions(sourceHeaders, targetHeaders, rules, ai);
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI mapping failed.";
    return {
      suggestions: rules,
      provider: "rules",
      warning: `AI suggestions are unavailable (${message}). Rule-based suggestions are shown instead.`,
    };
  }
}
