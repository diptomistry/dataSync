import { z } from "zod";
import { defaultNormalization } from "@/types/domain";

export const comparisonNameSchema = z.object({
  name: z.string().trim().min(1, "Enter a comparison name.").max(160),
});

export const presignSchema = z.object({
  comparisonId: z.uuid(),
  fileType: z.enum(["legacy", "target", "mapping"]),
  filename: z.string().trim().min(1).max(255),
  size: z.number().int().positive(),
});

export const completeUploadSchema = z.object({
  fileId: z.uuid(),
});

export const fileMetadataSchema = z.object({
  sheetName: z.string().max(200).nullable().optional(),
  rowCount: z.number().int().nonnegative().nullable().optional(),
  columnCount: z.number().int().nonnegative().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const suggestSchema = z.object({
  sourceHeaders: z.array(z.string().min(1).max(200)).min(1).max(200),
  targetHeaders: z.array(z.string().min(1).max(200)).min(1).max(200),
});

export const normalizationSchema = z.object({
  trimWhitespace: z.boolean().default(defaultNormalization.trimWhitespace),
  caseInsensitive: z.boolean().default(defaultNormalization.caseInsensitive),
  numericNormalization: z.boolean().default(defaultNormalization.numericNormalization),
  dateNormalization: z.boolean().default(defaultNormalization.dateNormalization),
  treatEmptyAsNull: z.boolean().default(defaultNormalization.treatEmptyAsNull),
});

export const resultRecordSchema = z.object({
  recordKey: z.record(z.string(), z.string().nullable()),
  recordKeyHash: z.string().min(16).max(128),
  recordKeyText: z.string().max(2000),
  status: z.enum(["fully_matched", "mismatched", "missing_in_legacy", "missing_in_target"]),
  legacyValues: z.record(z.string(), z.string().nullable()),
  targetValues: z.record(z.string(), z.string().nullable()),
  mismatchedColumns: z.array(z.string().max(200)).max(200),
});

export const resultBatchSchema = z.object({
  replace: z.boolean().default(false),
  records: z.array(resultRecordSchema).max(400),
});

export const completeComparisonSchema = z.object({
  legacySheetName: z.string().max(200).nullable(),
  targetSheetName: z.string().max(200).nullable(),
  mappingConfigId: z.uuid().nullable(),
  mappingSnapshot: z.record(z.string(), z.unknown()),
  primaryKeyConfig: z.record(z.string(), z.unknown()),
  normalizationConfig: normalizationSchema,
  summary: z.object({
    legacyRowCount: z.number().int().nonnegative(),
    targetRowCount: z.number().int().nonnegative(),
    fullyMatchedCount: z.number().int().nonnegative(),
    mismatchedCount: z.number().int().nonnegative(),
    missingInLegacyCount: z.number().int().nonnegative(),
    missingInTargetCount: z.number().int().nonnegative(),
    mismatchedCellsCount: z.number().int().nonnegative(),
    matchPercentage: z.number().min(0).max(100),
    duplicateKeysLegacy: z.number().int().nonnegative(),
    duplicateKeysTarget: z.number().int().nonnegative(),
    missingKeyValuesLegacy: z.number().int().nonnegative(),
    missingKeyValuesTarget: z.number().int().nonnegative(),
    duplicateStrategy: z.enum(["block", "keep_first"]),
  }),
});

export const inviteSchema = z.object({
  email: z.string().trim().email().max(320),
  role: z.enum(["admin", "user"]),
});

export const userUpdateSchema = z.object({
  role: z.enum(["admin", "user"]).optional(),
  status: z.enum(["active", "inactive"]).optional(),
});

export const mappingSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(500).nullable().optional(),
  isShared: z.boolean().default(false),
  sourceHeaders: z.array(z.string()),
  targetHeaders: z.array(z.string()),
  mappings: z.array(z.record(z.string(), z.unknown())),
  primaryKeyConfig: z.record(z.string(), z.unknown()),
  normalizationConfig: normalizationSchema,
});
