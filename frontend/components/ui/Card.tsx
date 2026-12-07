import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Card bg, 1px Rule border, 10px radius; optional mono label row on top (usually a FileLabel). */
export function Card({
  children,
  label,
  as: Tag = "div",
  className,
}: {
  children: ReactNode;
  label?: ReactNode;
  as?: "div" | "article" | "section" | "li";
  className?: string;
}) {
  return (
    <Tag data-card className={cn("min-w-0 rounded-lg border border-rule bg-card p-5 text-ink", className)}>
      {label && <div className="mb-3 border-b border-rule pb-3">{label}</div>}
      {children}
    </Tag>
  );
}
