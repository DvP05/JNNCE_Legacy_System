import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "success" | "warning" | "danger";

const tones: Record<BadgeTone, { border: string; mark: string }> = {
  neutral: { border: "border-rule", mark: "bg-ink-muted" },
  success: { border: "border-chart-3", mark: "bg-chart-3" },
  warning: { border: "border-chart-5", mark: "bg-chart-5" },
  danger: { border: "border-danger-ink", mark: "bg-danger-ink" },
};

/**
 * True status only (Verified, Pending review, Rejected) or an interactive
 * filter's state. Never decoration. Text is always ink; tone is a border + mark.
 */
export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  const t = tones[tone];
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium text-ink",
        t.border,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-[1px]", t.mark)} />
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}
