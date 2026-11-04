"use client";

import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileDropzone } from "@/components/common/file-dropzone";
import { FormField, MultiSelect } from "@/components/common/forms";
import { PageHeader, SectionHeader, StatCard } from "@/components/common/feedback";
import { ProcessStatus, type ProcessStep } from "@/components/common/process-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioItem } from "@/components/ui/simple";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { maxComparisonRows, maxKeyColumns, maxUploadBytes, HIGH_CONFIDENCE_THRESHOLD } from "@/config/limits";
import { analyzeKeyDuplicates, compareDatasets } from "@/lib/comparison/engine";
import { requestJson, uploadToSignedUrl } from "@/lib/client/http";
import { assertSupportedUpload } from "@/lib/excel/parse";
import { parseSpreadsheet } from "@/lib/excel/parse";
import { applySavedMapping } from "@/lib/mapping/apply-saved";
import { importMappingsFromRows } from "@/lib/mapping/import";
import { mappingsFromSuggestions } from "@/lib/mapping/merge";
import { createClient } from "@/lib/supabase/client";
import {
  defaultNormalization,
  isConfirmedMapping,
  type ColumnMapping,
  type DuplicateStrategy,
  type NormalizationConfig,
  type ParsedSheet,
} from "@/types/domain";
import type { MappingConfigRow } from "@/types/database";

type Step = "upload" | "mapping";
type BusyPhase = "prepare" | "compare" | null;

const PREPARE_STEPS: ProcessStep[] = [
  { id: "create", label: "Create comparison" },
  { id: "legacy", label: "Upload and parse legacy file" },
  { id: "target", label: "Upload and parse target file" },
  { id: "mapping", label: "Prepare column mapping" },
];

const COMPARE_STEPS: ProcessStep[] = [
  { id: "reconcile", label: "Reconcile records" },
  { id: "save", label: "Save comparison results" },
  { id: "complete", label: "Finalize summary" },
  { id: "open", label: "Open results page" },
];

interface SideState {
  file: File;
  fileId: string;
  sheets: ParsedSheet[];
  sheetName: string;
}

export function ComparisonWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const requestedMappingId = searchParams.get("mapping");
  const [step, setStep] = useState<Step>("upload");
  const [name, setName] = useState("Customer reconciliation");
  const [comparisonId, setComparisonId] = useState<string | null>(null);
  const [legacyFile, setLegacyFile] = useState<File | null>(null);
  const [targetFile, setTargetFile] = useState<File | null>(null);
  const [mappingFile, setMappingFile] = useState<File | null>(null);
  const [legacy, setLegacy] = useState<SideState | null>(null);
  const [target, setTarget] = useState<SideState | null>(null);
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);
  const [keyColumns, setKeyColumns] = useState<string[]>([]);
  const [normalization, setNormalization] = useState<NormalizationConfig>(defaultNormalization);
  const [strategy, setStrategy] = useState<DuplicateStrategy>("block");
  const [acknowledgeDuplicates, setAcknowledgeDuplicates] = useState(false);
  const [acknowledgeMissingKeys, setAcknowledgeMissingKeys] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [busyPhase, setBusyPhase] = useState<BusyPhase>(null);
  const [processStepId, setProcessStepId] = useState("create");
  const [progress, setProgress] = useState(0);
  const [issues, setIssues] = useState<string[]>([]);
  const [selectedMappingId, setSelectedMappingId] = useState<string | null>(requestedMappingId);
  const [selectedMappingName, setSelectedMappingName] = useState<string | null>(null);
  const busy = busyPhase != null;

  const savedMappingsQuery = useQuery({
    queryKey: ["mappings"],
    enabled: step === "mapping",
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("mapping_configs")
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data as MappingConfigRow[];
    },
  });

  const usableSavedMappings = useMemo(() => {
    return (savedMappingsQuery.data ?? []).filter((mapping) => {
      const entries = Array.isArray(mapping.mappings) ? mapping.mappings : [];
      return entries.length > 0;
    });
  }, [savedMappingsQuery.data]);

  const legacySheet = legacy?.sheets.find((sheet) => sheet.name === legacy.sheetName) ?? null;
  const targetSheet = target?.sheets.find((sheet) => sheet.name === target.sheetName) ?? null;

  const duplicateReport = useMemo(() => {
    if (!legacySheet || !targetSheet || keyColumns.length === 0) return null;
    const confirmed = mappings.filter(isConfirmedMapping);
    const targetColumns = keyColumns.map(
      (column) => confirmed.find((mapping) => mapping.source === column)?.target ?? "",
    );
    return {
      legacy: analyzeKeyDuplicates(legacySheet.rows, keyColumns, normalization),
      target: targetColumns.every(Boolean)
        ? analyzeKeyDuplicates(targetSheet.rows, targetColumns, normalization)
        : { duplicateKeyCount: 0, examples: [] },
    };
  }, [keyColumns, legacySheet, mappings, normalization, targetSheet]);

  async function prepare() {
    if (!legacyFile || !targetFile) {
      toast.error("Upload both the legacy and target files.");
      return;
    }
    setBusyPhase("prepare");
    setProcessStepId("create");
    setProgress(0.05);
    setIssues([]);
    try {
      assertSupportedUpload(legacyFile.name, legacyFile.size, maxUploadBytes());
      assertSupportedUpload(targetFile.name, targetFile.size, maxUploadBytes());
      if (mappingFile) assertSupportedUpload(mappingFile.name, mappingFile.size, maxUploadBytes());
      const created = comparisonId
        ? { id: comparisonId }
        : await requestJson<{ id: string }>("/api/comparisons", {
            method: "POST",
            body: JSON.stringify({ name }),
          });
      setComparisonId(created.id);
      setProcessStepId("legacy");
      setProgress(0.15);
      const legacyParsed = await storeSide(created.id, legacyFile, "legacy", (value) => {
        setProgress(0.15 + value * 0.25);
      });
      setProcessStepId("target");
      setProgress(0.45);
      const targetParsed = await storeSide(created.id, targetFile, "target", (value) => {
        setProgress(0.45 + value * 0.25);
      });
      setLegacy(legacyParsed);
      setTarget(targetParsed);
      const sourceHeaders = legacyParsed.sheets[0]?.headers ?? [];
      const targetHeaders = targetParsed.sheets[0]?.headers ?? [];
      let nextMappings: ColumnMapping[] = [];
      let nextKeys = sourceHeaders[0] ? [sourceHeaders[0]] : [];
      let nextStrategy: DuplicateStrategy = "block";
      let nextNormalization = defaultNormalization;
      let nextSelectedId: string | null = null;
      let nextSelectedName: string | null = null;
      let nextWarning: string | null = null;
      let nextIssues: string[] = [];
      setProcessStepId("mapping");
      setProgress(0.75);
      if (mappingFile) {
        const importedSheets = await parseSpreadsheet(mappingFile.name, await mappingFile.arrayBuffer());
        const imported = importMappingsFromRows(
          importedSheets[0]?.headers ?? [],
          importedSheets[0]?.rows ?? [],
          sourceHeaders,
          targetHeaders,
        );
        nextIssues = imported.errors;
        nextMappings = imported.mappings;
        await storeSide(created.id, mappingFile, "mapping", (value) => {
          setProgress(0.75 + value * 0.1);
        });
      }

      if (requestedMappingId) {
        setProgress(0.9);
        const supabase = createClient();
        const { data: saved, error: savedError } = await supabase
          .from("mapping_configs")
          .select("*")
          .eq("id", requestedMappingId)
          .maybeSingle();
        if (savedError) throw new Error(savedError.message);
        if (saved) {
          const applied = applySavedMapping(sourceHeaders, targetHeaders, {
            id: saved.id,
            name: saved.name,
            mappings: saved.mappings,
            primaryKeyConfig: saved.primary_key_config,
            normalizationConfig: saved.normalization_config,
          });
          nextMappings = applied.mappings;
          nextKeys = applied.keyColumns;
          nextStrategy = applied.duplicateStrategy;
          nextNormalization = applied.normalization;
          nextSelectedId = applied.mappingConfigId;
          nextSelectedName = saved.name;
          nextIssues = applied.warnings;
          nextWarning =
            applied.warnings.length > 0
              ? `Applied "${saved.name}" with ${applied.warnings.length} adjustment(s). Review ignored or missing columns before comparing.`
              : `Applied saved mapping "${saved.name}".`;
        } else {
          nextWarning = "The selected saved mapping was not found. Suggestions were generated instead.";
        }
      }

      if (nextMappings.length === 0) {
        setProgress(0.92);
        const suggestion = await requestJson<{
          suggestions: Array<{ source: string; target: string; confidence: number; reason: string; origin: "rule" | "openai" }>;
          warning?: string;
        }>("/api/mappings/suggest", {
          method: "POST",
          body: JSON.stringify({ sourceHeaders, targetHeaders }),
        });
        nextMappings = mappingsFromSuggestions(suggestion.suggestions);
        nextWarning = nextWarning ?? suggestion.warning ?? null;
      }
      setProgress(1);
      setMappings(nextMappings);
      setKeyColumns(nextKeys);
      setStrategy(nextStrategy);
      setNormalization(nextNormalization);
      setSelectedMappingId(nextSelectedId);
      setSelectedMappingName(nextSelectedName);
      setIssues(nextIssues);
      setWarning(nextWarning);
      setStep("mapping");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusyPhase(null);
      setProgress(0);
      setProcessStepId("create");
    }
  }

  async function compare() {
    if (!legacySheet || !targetSheet || !comparisonId) return;
    if (legacySheet.rows.length > maxComparisonRows() || targetSheet.rows.length > maxComparisonRows()) {
      toast.error(`Each file must contain at most ${maxComparisonRows().toLocaleString()} data rows.`);
      return;
    }
    setBusyPhase("compare");
    setProcessStepId("reconcile");
    setProgress(0.08);
    setIssues([]);
    try {
      const result = compareDatasets({
        legacyRows: legacySheet.rows,
        targetRows: targetSheet.rows,
        mappings,
        sourceKeyColumns: keyColumns,
        normalization,
        duplicateStrategy: strategy,
        acknowledgeDuplicates,
        acknowledgeMissingKeys,
      });
      if (!result.ok) {
        setIssues(result.issues.flatMap((issue) => [`${issue.side}: ${issue.type} (${issue.count})`, ...issue.examples]));
        setBusyPhase(null);
        setProgress(0);
        return;
      }
      setProcessStepId("save");
      setProgress(0.2);
      const batchSize = 200;
      for (let index = 0; index < result.records.length; index += batchSize) {
        await requestJson(`/api/comparisons/${comparisonId}/results`, {
          method: "POST",
          body: JSON.stringify({
            replace: index === 0,
            records: result.records.slice(index, index + batchSize),
          }),
        });
        const saved = Math.min(index + batchSize, result.records.length);
        setProgress(0.2 + (saved / Math.max(result.records.length, 1)) * 0.55);
      }
      if (result.records.length === 0) {
        await requestJson(`/api/comparisons/${comparisonId}/results`, {
          method: "POST",
          body: JSON.stringify({ replace: true, records: [] }),
        });
      }
      setProcessStepId("complete");
      setProgress(0.85);
      await requestJson(`/api/comparisons/${comparisonId}/complete`, {
        method: "POST",
        body: JSON.stringify({
          legacySheetName: legacySheet.name,
          targetSheetName: targetSheet.name,
          mappingConfigId: selectedMappingId,
          mappingSnapshot: {
            mappings,
            mappingConfigId: selectedMappingId,
            mappingName: selectedMappingName,
          },
          primaryKeyConfig: {
            sourceColumns: keyColumns,
            duplicateStrategy: strategy,
          },
          normalizationConfig: normalization,
          summary: result.summary,
        }),
      });
      setProcessStepId("open");
      setProgress(0.95);
      toast.success("Comparison completed.");
      router.push(`/comparisons/${comparisonId}`);
      // Keep the loading panel visible until the results route takes over.
      return;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Comparison failed.");
      setBusyPhase(null);
      setProgress(0);
      setProcessStepId("reconcile");
    }
  }

  async function saveMapping() {
    if (!legacySheet || !targetSheet) return;
    const mappingName = window.prompt("Mapping name");
    if (!mappingName) return;
    try {
      const created = await requestJson<{ id: string }>("/api/mappings", {
        method: "POST",
        body: JSON.stringify({
          name: mappingName,
          isShared: false,
          sourceHeaders: legacySheet.headers,
          targetHeaders: targetSheet.headers,
          mappings,
          primaryKeyConfig: { sourceColumns: keyColumns, duplicateStrategy: strategy },
          normalizationConfig: normalization,
        }),
      });
      setSelectedMappingId(created.id);
      setSelectedMappingName(mappingName);
      await queryClient.invalidateQueries({ queryKey: ["mappings"] });
      toast.success("Mapping saved. You can reuse it on future comparisons.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save mapping.");
    }
  }

  function applyLibraryMapping(mappingId: string) {
    if (!legacySheet || !targetSheet) return;
    if (mappingId === "__none") {
      setSelectedMappingId(null);
      setSelectedMappingName(null);
      return;
    }
    const saved = usableSavedMappings.find((mapping) => mapping.id === mappingId);
    if (!saved) {
      toast.error("That saved mapping is no longer available.");
      return;
    }
    const applied = applySavedMapping(legacySheet.headers, targetSheet.headers, {
      id: saved.id,
      name: saved.name,
      mappings: saved.mappings,
      primaryKeyConfig: saved.primary_key_config,
      normalizationConfig: saved.normalization_config,
    });
    setMappings(applied.mappings);
    setKeyColumns(applied.keyColumns);
    setStrategy(applied.duplicateStrategy);
    setNormalization(applied.normalization);
    setSelectedMappingId(applied.mappingConfigId);
    setSelectedMappingName(saved.name);
    setIssues(applied.warnings);
    setWarning(
      applied.warnings.length > 0
        ? `Applied "${saved.name}" with ${applied.warnings.length} adjustment(s). Review ignored or missing columns before comparing.`
        : `Applied saved mapping "${saved.name}".`,
    );
    toast.success(`Loaded mapping "${saved.name}".`);
  }

  return (
    <div>
      <PageHeader
        title="New comparison"
        description="Upload two datasets, confirm the column mapping, then reconcile the records."
        actions={
          <Button variant="outline" asChild>
            <a href="/samples/legacy-customers.xlsx">Download samples</a>
          </Button>
        }
      />
      <ol className="mb-6 grid gap-2 sm:grid-cols-3">
        {["Upload files", "Configure mapping", "Compare results"].map((label, index) => {
          const activeIndex = busyPhase === "compare" ? 2 : step === "upload" ? 0 : 1;
          return (
            <li
              key={label}
              className={`rounded-lg border px-3 py-2 text-sm ${index === activeIndex ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card"}`}
            >
              {index + 1}. {label}
            </li>
          );
        })}
      </ol>
      {busyPhase === "prepare" ? (
        <ProcessStatus
          className="mb-6"
          title="Preparing your comparison"
          description="Uploading files, parsing worksheets, and building column suggestions."
          steps={PREPARE_STEPS}
          currentStepId={processStepId}
          progress={progress}
        />
      ) : null}
      {busyPhase === "compare" ? (
        <ProcessStatus
          className="mb-6"
          title="Running comparison"
          description="Reconciling records and opening the results page when everything is saved."
          steps={COMPARE_STEPS}
          currentStepId={processStepId}
          progress={progress}
        />
      ) : null}
      {step === "upload" ? (
        <div className={`space-y-4 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {requestedMappingId ? (
            <p className="rounded-lg border border-primary/30 bg-accent px-3 py-2 text-sm text-accent-foreground">
              A saved mapping is selected. Upload both files and continue. The mapping will load on the next step.
            </p>
          ) : null}
          <FormField label="Comparison name" htmlFor="comparison-name">
            <Input id="comparison-name" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} />
          </FormField>
          <div className="grid gap-4 lg:grid-cols-2">
            <FileDropzone label="Legacy file" description="Required. Excel or CSV." file={legacyFile} onFile={setLegacyFile} onClear={() => setLegacyFile(null)} />
            <FileDropzone label="Target file" description="Required. Excel or CSV." file={targetFile} onFile={setTargetFile} onClear={() => setTargetFile(null)} />
          </div>
          <FileDropzone label="Mapping file" description="Optional source-to-target mapping." file={mappingFile} onFile={setMappingFile} onClear={() => setMappingFile(null)} />
          <Button onClick={prepare} disabled={busy}>
            {busyPhase === "prepare" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busyPhase === "prepare" ? "Preparing…" : "Continue"}
          </Button>
        </div>
      ) : (
        <div className={`space-y-6 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {warning ? <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">{warning}</p> : null}
          <div className="grid gap-4 md:grid-cols-2">
            <SheetPanel title="Legacy" side={legacy} onSheet={(sheetName) => legacy && setLegacy({ ...legacy, sheetName })} />
            <SheetPanel title="Target" side={target} onSheet={(sheetName) => target && setTarget({ ...target, sheetName })} />
          </div>
          <SectionHeader title="Column mapping" description="Suggestions stay unconfirmed until you accept them. Low-confidence matches are never applied automatically." />
          <div className="rounded-xl border border-border bg-card p-4">
            <FormField label="Use a saved mapping" htmlFor="saved-mapping">
              <Select
                value={selectedMappingId ?? "__none"}
                onValueChange={applyLibraryMapping}
                disabled={savedMappingsQuery.isLoading}
              >
                <SelectTrigger id="saved-mapping">
                  <SelectValue placeholder={savedMappingsQuery.isLoading ? "Loading mappings…" : "Choose a saved mapping"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Do not use a saved mapping</SelectItem>
                  {usableSavedMappings.map((mapping) => (
                    <SelectItem key={mapping.id} value={mapping.id}>
                      {mapping.name}
                      {mapping.is_shared ? " · Shared" : " · Personal"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <p className="mt-2 text-xs text-muted-foreground">
              {usableSavedMappings.length === 0
                ? "Save a mapping below after confirming columns. It will appear here for the next comparison."
                : selectedMappingName
                  ? `Currently using "${selectedMappingName}". You can still edit individual columns after loading it.`
                  : "Loading a saved mapping fills column pairs, primary key, and normalization options."}
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[48rem] text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  {["Source", "Target", "Confidence", "Status", "Reason", ""].map((heading) => (
                    <th key={heading} className="px-3 py-2 font-medium">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(legacySheet?.headers ?? []).map((header) => {
                  const mapping = mappings.find((item) => item.source === header) ?? {
                    source: header,
                    target: null,
                    confidence: 0,
                    reason: "No suggestion",
                    status: "suggested" as const,
                    origin: "rule" as const,
                  };
                  return (
                    <tr key={header} className="border-t border-border">
                      <td className="px-3 py-2">{header}</td>
                      <td className="px-3 py-2">
                        <Select
                          value={mapping.target ?? "__ignore"}
                          onValueChange={(value) => updateMapping(header, { target: value === "__ignore" ? null : value, status: value === "__ignore" ? "ignored" : "manual", origin: "user", confidence: 1, reason: "Selected manually." })}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__ignore">Ignore</SelectItem>
                            {(targetSheet?.headers ?? []).map((targetHeader) => (
                              <SelectItem key={targetHeader} value={targetHeader}>{targetHeader}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-2">{Math.round(mapping.confidence * 100)}%</td>
                      <td className="px-3 py-2 capitalize">{mapping.status} · {mapping.origin}</td>
                      <td className="px-3 py-2 text-muted-foreground">{mapping.reason}</td>
                      <td className="px-3 py-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateMapping(header, { status: mapping.status === "confirmed" || mapping.status === "manual" ? "suggested" : "confirmed" })}
                        >
                          {mapping.status === "confirmed" || mapping.status === "manual" ? "Edit" : "Confirm"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setMappings((current) => current.map((mapping) => mapping.confidence >= HIGH_CONFIDENCE_THRESHOLD && mapping.target ? { ...mapping, status: "confirmed" } : mapping))}>
              Confirm suggestions above 85%
            </Button>
            <Button variant="outline" onClick={saveMapping}>Save mapping</Button>
            <Button variant="ghost" onClick={() => setStep("upload")}>Back</Button>
          </div>
          <SectionHeader title="Primary key" description="Use one column or a composite of several. Duplicate keys must be resolved or explicitly kept as the first row." />
          <MultiSelect
            label="Select key columns"
            options={legacySheet?.headers ?? []}
            value={keyColumns}
            max={maxKeyColumns()}
            onChange={setKeyColumns}
          />
          {duplicateReport && (duplicateReport.legacy.duplicateKeyCount > 0 || duplicateReport.target.duplicateKeyCount > 0) ? (
            <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
              <p>Duplicate keys: legacy {duplicateReport.legacy.duplicateKeyCount}, target {duplicateReport.target.duplicateKeyCount}.</p>
              <p className="mt-1 text-muted-foreground">{[...duplicateReport.legacy.examples, ...duplicateReport.target.examples].join(", ")}</p>
            </div>
          ) : null}
          <RadioGroup value={strategy} onValueChange={(value) => setStrategy(value as DuplicateStrategy)} className="flex gap-4 text-sm">
            <label className="flex items-center gap-2"><RadioItem value="block" /> Block comparison</label>
            <label className="flex items-center gap-2"><RadioItem value="keep_first" /> Keep the first row of each duplicate key</label>
          </RadioGroup>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={acknowledgeDuplicates} onCheckedChange={setAcknowledgeDuplicates} />
            I understand keep-first uses only the earliest row for each duplicate key.
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={acknowledgeMissingKeys} onCheckedChange={setAcknowledgeMissingKeys} />
            Exclude rows whose primary key is empty.
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Toggle label="Trim whitespace" checked={normalization.trimWhitespace} onChange={(trimWhitespace) => setNormalization({ ...normalization, trimWhitespace })} />
            <Toggle label="Case-insensitive" checked={normalization.caseInsensitive} onChange={(caseInsensitive) => setNormalization({ ...normalization, caseInsensitive })} />
            <Toggle label="Normalize numbers" checked={normalization.numericNormalization} onChange={(numericNormalization) => setNormalization({ ...normalization, numericNormalization })} />
            <Toggle label="Normalize dates" checked={normalization.dateNormalization} onChange={(dateNormalization) => setNormalization({ ...normalization, dateNormalization })} />
          </div>
          {issues.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
              {issues.map((issue) => <li key={issue}>{issue}</li>)}
            </ul>
          ) : null}
          <Button onClick={compare} disabled={busy}>
            {busyPhase === "compare" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busyPhase === "compare"
              ? processStepId === "open"
                ? "Opening results…"
                : "Comparing…"
              : "Compare records"}
          </Button>
        </div>
      )}
    </div>
  );

  function updateMapping(source: string, patch: Partial<ColumnMapping>) {
    setMappings((current) => {
      const existing = current.find((mapping) => mapping.source === source);
      if (!existing) {
        return [...current, { source, target: null, confidence: 0, reason: "", status: "manual", origin: "user", ...patch }];
      }
      return current.map((mapping) => (mapping.source === source ? { ...mapping, ...patch } : mapping));
    });
  }
}

function SheetPanel({
  title,
  side,
  onSheet,
}: {
  title: string;
  side: SideState | null;
  onSheet: (sheetName: string) => void;
}) {
  const sheet = side?.sheets.find((item) => item.name === side.sheetName);
  if (!side || !sheet) return null;
  return (
    <div className="space-y-3">
      <SectionHeader title={title} description={side.file.name} />
      {side.sheets.length > 1 ? (
        <Select value={side.sheetName} onValueChange={onSheet}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {side.sheets.map((item) => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : null}
      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Rows" value={sheet.rows.length} />
        <StatCard label="Columns" value={sheet.headers.length} />
        <StatCard label="Empty rows" value={sheet.emptyRowCount} />
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

async function storeSide(
  comparisonId: string,
  file: File,
  fileType: "legacy" | "target" | "mapping",
  onProgress: (value: number) => void,
): Promise<SideState> {
  const presign = await requestJson<{ fileId: string; uploadUrl: string; contentType: string }>(
    "/api/uploads/presign",
    {
      method: "POST",
      body: JSON.stringify({ comparisonId, fileType, filename: file.name, size: file.size }),
    },
  );
  await uploadToSignedUrl(presign.uploadUrl, file, presign.contentType, onProgress);
  await requestJson("/api/uploads/complete", {
    method: "POST",
    body: JSON.stringify({ fileId: presign.fileId }),
  });
  const sheets = await parseSpreadsheet(file.name, await file.arrayBuffer());
  const sheet = sheets[0];
  if (!sheet) throw new Error(`${file.name} did not contain a worksheet.`);
  await requestJson(`/api/files/${presign.fileId}`, {
    method: "PATCH",
    body: JSON.stringify({
      sheetName: sheet.name,
      rowCount: sheet.rows.length,
      columnCount: sheet.headers.length,
      metadata: { headers: sheet.headers, sheetNames: sheets.map((item) => item.name), emptyRowCount: sheet.emptyRowCount },
    }),
  });
  return { file, fileId: presign.fileId, sheets, sheetName: sheet.name };
}
