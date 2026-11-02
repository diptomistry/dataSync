import { isOpenAiConfigured } from "@/config/env";
import { suggestMappingsWithProviders } from "@/lib/mapping/merge";
import { ruleBasedMappingProvider } from "@/lib/mapping/rule-based";
import type { ColumnMappingProvider, MappingInput } from "@/types/domain";

export async function suggestColumnMappings(
  input: MappingInput,
  providers?: ColumnMappingProvider[],
) {
  const selected =
    providers ??
    [
      ruleBasedMappingProvider,
      ...(isOpenAiConfigured() ? [await loadOpenAiProvider()] : []),
    ];
  return suggestMappingsWithProviders(input.sourceHeaders, input.targetHeaders, selected);
}

async function loadOpenAiProvider(): Promise<ColumnMappingProvider> {
  const providerModule = await import("@/lib/openai/mapping-provider");
  return providerModule.openAiMappingProvider;
}
