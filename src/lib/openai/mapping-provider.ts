import "server-only";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { isOpenAiConfigured, readServerEnv } from "@/config/env";
import { aiMappingResponseSchema, parseAiMappingResponse } from "@/lib/openai/schema";
import type { ColumnMappingProvider } from "@/types/domain";

export const openAiMappingProvider: ColumnMappingProvider = {
  name: "openai",
  async suggestMappings(input) {
    if (!isOpenAiConfigured()) {
      throw new Error("OPENAI_API_KEY is not configured");
    }
    const env = readServerEnv();
    const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    const completion = await client.chat.completions.parse({
      model: env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "You map spreadsheet column headers. Use only the provided header names. Do not invent columns. Return a confidence between 0 and 1 and a short reason. Omit weak matches below 0.5.",
        },
        {
          role: "user",
          content: JSON.stringify({
            sourceHeaders: input.sourceHeaders,
            targetHeaders: input.targetHeaders,
          }),
        },
      ],
      response_format: zodResponseFormat(aiMappingResponseSchema, "column_mappings"),
    });
    const parsed = completion.choices[0]?.message.parsed;
    if (!parsed) throw new Error("OpenAI returned an empty mapping response.");
    return parseAiMappingResponse(parsed, input.sourceHeaders, input.targetHeaders);
  },
};
