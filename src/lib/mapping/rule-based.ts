import { scoreHeaders } from "@/lib/mapping/headers";
import { SUGGESTION_THRESHOLD } from "@/config/limits";
import type { ColumnMappingProvider, MappingSuggestion } from "@/types/domain";

export function suggestRuleMappings(
  sourceHeaders: string[],
  targetHeaders: string[],
): MappingSuggestion[] {
  const candidates: MappingSuggestion[] = [];
  sourceHeaders.forEach((source) => {
    targetHeaders.forEach((target) => {
      const scored = scoreHeaders(source, target);
      if (!scored || scored.confidence < SUGGESTION_THRESHOLD) return;
      candidates.push({
        source,
        target,
        confidence: scored.confidence,
        reason: scored.reason,
        origin: "rule",
      });
    });
  });
  candidates.sort(
    (left, right) =>
      right.confidence - left.confidence || left.source.localeCompare(right.source),
  );
  const usedSources = new Set<string>();
  const usedTargets = new Set<string>();
  const selected: MappingSuggestion[] = [];
  candidates.forEach((candidate) => {
    if (usedSources.has(candidate.source) || usedTargets.has(candidate.target)) return;
    usedSources.add(candidate.source);
    usedTargets.add(candidate.target);
    selected.push(candidate);
  });
  return selected.sort(
    (left, right) => sourceHeaders.indexOf(left.source) - sourceHeaders.indexOf(right.source),
  );
}

export const ruleBasedMappingProvider: ColumnMappingProvider = {
  name: "rules",
  async suggestMappings(input) {
    return suggestRuleMappings(input.sourceHeaders, input.targetHeaders);
  },
};
