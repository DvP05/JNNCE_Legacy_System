import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The one page container: same width and side padding as SiteHeader, so edges line up. */
export const container = "mx-auto w-full max-w-6xl px-4 sm:px-6";

/** <main> in the page container with the standard vertical rhythm. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn(container, "min-w-0 py-10 sm:py-16", className)}>{children}</main>;
}
