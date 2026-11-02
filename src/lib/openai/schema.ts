import { z } from "zod";
import type { MappingSuggestion } from "@/types/domain";

export const aiMappingResponseSchema = z.object({
  mappings: z.array(
    z.object({
      source: z.string().min(1),
      target: z.string().min(1),
      confidence: z.number(),
      reason: z.string(),
    }),
  ),
});

export function parseAiMappingResponse(
  payload: unknown,
  sourceHeaders: string[],
  targetHeaders: string[],
): MappingSuggestion[] {
  const parsed = aiMappingResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("The AI mapping response did not match the required format.");
  }
  const sources = new Set(sourceHeaders);
  const targets = new Set(targetHeaders);
  return parsed.data.mappings.map((mapping) => {
    const confidence =
      mapping.confidence > 1 && mapping.confidence <= 100
        ? mapping.confidence / 100
        : mapping.confidence;
    if (confidence < 0 || confidence > 1) {
      throw new Error("The AI mapping response contained an invalid confidence score.");
    }
    if (!sources.has(mapping.source) || !targets.has(mapping.target)) {
      throw new Error("The AI mapping response referenced a column that does not exist.");
    }
    return {
      source: mapping.source,
      target: mapping.target,
      confidence,
      reason: mapping.reason,
      origin: "openai" as const,
    };
  });
}
