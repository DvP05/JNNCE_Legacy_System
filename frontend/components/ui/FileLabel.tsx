import { cn } from "@/lib/utils";

/** Ledger "file" row: FILE 07 · ML ENGINEER · N=11. Parts are joined with a middle dot. */
export function FileLabel({
  parts,
  className,
}: {
  parts: ReadonlyArray<string | number>;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "min-w-0 break-words font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted",
        className,
      )}
    >
      {parts.join(" · ")}
    </p>
  );
}
