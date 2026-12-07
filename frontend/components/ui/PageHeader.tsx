import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Eyebrow } from "./Eyebrow";

/** Mono eyebrow + display headline + one-paragraph description + actions. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("min-w-0 space-y-4", className)}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h1 className="break-words font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-6xl">
        {title}
      </h1>
      {description && <p className="max-w-[60ch] text-lg text-ink-muted">{description}</p>}
      {actions && <div className="flex flex-wrap gap-3 pt-2">{actions}</div>}
    </header>
  );
}
