import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "text-3xl",
  md: "text-4xl",
  lg: "text-5xl",
} as const;

/** Big display number over a mono label. `sm` for ledger rows, `lg` (default) for headers. */
export function Stat({
  value,
  label,
  size = "lg",
  className,
}: {
  value: ReactNode;
  label: ReactNode;
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <p
        className={cn(
          "font-display font-extrabold tracking-[-0.02em] text-ink tabular-nums",
          sizes[size],
          "leading-[0.95]", // after the size: merging a font size drops an earlier leading
        )}
      >
        {value}
      </p>
      <p className="mt-2 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">{label}</p>
    </div>
  );
}
