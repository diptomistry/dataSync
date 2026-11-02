"use client";

import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

export function FormField({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

export function DatePicker(props: React.ComponentProps<"input">) {
  return <Input type="date" {...props} />;
}

export function MultiSelect({
  label,
  options,
  value,
  onChange,
  max,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  max?: number;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-full justify-between font-normal">
          <span className="truncate">{value.length ? value.join(" + ") : label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72">
        <div className="max-h-64 space-y-2 overflow-auto">
          {options.map((option) => {
            const checked = value.includes(option);
            return (
              <label key={option} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) => {
                    if (next === true) {
                      if (max && value.length >= max) return;
                      onChange([...value, option]);
                    } else {
                      onChange(value.filter((item) => item !== option));
                    }
                  }}
                />
                {option}
              </label>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
