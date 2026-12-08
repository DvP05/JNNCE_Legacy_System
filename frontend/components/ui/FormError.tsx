import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A form- or list-level error (usually from the server), announced once as
 * role="alert". Field-level validation goes through Field's `error` instead;
 * never show the same message in both.
 */
export function FormError({ children, className }: { children?: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className={cn("break-words text-sm font-medium text-danger-ink", className)}>
      {children}
    </p>
  );
}
