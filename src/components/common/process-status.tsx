import { CheckCircle2, Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/simple";
import { cn } from "@/lib/utils";

export interface ProcessStep {
  id: string;
  label: string;
}

export function ProcessStatus({
  title,
  description,
  steps,
  currentStepId,
  progress,
  className,
}: {
  title: string;
  description?: string;
  steps: ProcessStep[];
  currentStepId: string;
  progress: number;
  className?: string;
}) {
  const currentIndex = Math.max(
    0,
    steps.findIndex((step) => step.id === currentStepId),
  );
  const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card p-4 shadow-sm",
        className,
      )}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-full bg-primary/10 p-2 text-primary">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">{title}</p>
              {description ? (
                <p className="mt-1 text-sm text-muted-foreground">{description}</p>
              ) : null}
            </div>
            <span className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground">
              {percent}%
            </span>
          </div>
          <Progress value={percent} className="mt-3" />
          <ol className="mt-4 grid gap-2 sm:grid-cols-2">
            {steps.map((step, index) => {
              const done = index < currentIndex;
              const active = index === currentIndex;
              return (
                <li
                  key={step.id}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                    active
                      ? "border-primary/40 bg-accent text-accent-foreground"
                      : done
                        ? "border-border bg-muted/60 text-foreground"
                        : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  ) : active ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full border border-border text-[10px]">
                      {index + 1}
                    </span>
                  )}
                  <span>{step.label}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
