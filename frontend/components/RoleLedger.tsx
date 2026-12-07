import Link from "next/link";
import { FileLabel } from "@/components/ui/FileLabel";
import { Stat } from "@/components/ui/Stat";
import type { RoleSummary } from "@/lib/api";

/** Two-digit ledger file number (01, 02 …) for the nth role in the branch list. */
export function fileNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

/**
 * Roles as ledger rows: mono file number, role name in display type, the
 * people count (or "fewer than 5" — never a number below K), and an arrow.
 * Counts are per role only; nothing here sums them (RC5).
 */
export function RoleLedger({ roles }: { roles: ReadonlyArray<RoleSummary> }) {
  return (
    <ol className="border-t border-rule">
      {roles.map((r, i) => (
        <li key={r.key} className="border-b border-rule">
          <Link
            href={`/roles/${r.key}`}
            className="group grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-end gap-x-4 gap-y-2 py-5 sm:grid-cols-[5rem_minmax(0,1fr)_8rem_1.5rem] sm:items-center sm:py-6"
          >
            <FileLabel parts={[`File ${fileNumber(i)}`]} className="col-span-2 sm:col-span-1" />
            <span className="break-words font-display text-2xl font-bold leading-[0.95] tracking-[-0.02em] text-ink transition-colors duration-150 group-hover:text-path motion-reduce:transition-none sm:text-4xl">
              {r.name}
            </span>
            {r.people === null ? (
              <p className="text-right font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
                fewer than 5
              </p>
            ) : (
              <Stat size="sm" value={r.people} label="seniors" className="text-right" />
            )}
            <span
              aria-hidden="true"
              className="hidden text-right text-xl text-ink transition-transform duration-150 group-hover:translate-x-1 motion-reduce:transition-none sm:block"
            >
              →
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
