import type { ReactNode } from "react";

/**
 * A pattern's share: optional name on the left, "N people · P%" in mono on the
 * right, and a Path-orange bar below (the path colour marks "how many walked it").
 */
export function ShareBar({ people, share, label }: { people: number; share: number; label?: ReactNode }) {
  const pct = Math.round(share * 100);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        {label != null && <span className="min-w-0 break-words font-medium text-ink">{label}</span>}
        <span className="ml-auto shrink-0 font-mono text-xs font-medium tracking-[0.06em] text-ink-muted tabular-nums">
          {`${people} ${people === 1 ? "person" : "people"} · ${pct}%`}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-paper-deep">
        <div
          data-testid="share-bar-fill"
          className="h-full rounded-[2px] bg-path"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
