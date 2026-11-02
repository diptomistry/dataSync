"use client";

import { FileSpreadsheet, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/utils";

export function FileDropzone({
  label,
  description,
  file,
  onFile,
  onClear,
  accept = ".xlsx,.xls,.csv",
}: {
  label: string;
  description: string;
  file: File | null;
  onFile: (file: File) => void;
  onClear: () => void;
  accept?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(false);
  return (
    <div
      className={`rounded-xl border border-dashed p-4 ${active ? "border-primary bg-accent" : "border-border bg-card"}`}
      onDragOver={(event) => {
        event.preventDefault();
        setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={(event) => {
        event.preventDefault();
        setActive(false);
        const next = event.dataTransfer.files[0];
        if (next) onFile(next);
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{label}</p>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <Upload className="h-4 w-4 text-muted-foreground" />
      </div>
      {file ? (
        <div className="mt-4 flex items-center justify-between rounded-lg bg-muted px-3 py-2">
          <div className="flex items-center gap-2 text-sm">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            <span>{file.name}</span>
            <span className="text-muted-foreground">{formatBytes(file.size)}</span>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClear} aria-label="Remove file">
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" className="mt-4" onClick={() => inputRef.current?.click()}>
          Choose file
        </Button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(event) => {
          const next = event.target.files?.[0];
          if (next) onFile(next);
          event.target.value = "";
        }}
      />
    </div>
  );
}
