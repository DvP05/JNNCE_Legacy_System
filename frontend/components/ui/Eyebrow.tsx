import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Mono uppercase section label ("02 — HOW IT WORKS"). Plain text — never a pill. */
export function Eyebrow({
  children,
  as: Tag = "p",
  className,
}: {
  children: ReactNode;
  as?: "p" | "span" | "div";
  className?: string;
}) {
  return (
    <Tag
      className={cn(
        "font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
