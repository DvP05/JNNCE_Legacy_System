import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Big display number over a mono label. */
export function Stat({ value, label, className }: { value: ReactNode; label: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink tabular-nums">
        {value}
      </p>
      <p className="mt-2 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">{label}</p>
    </div>
  );
}
