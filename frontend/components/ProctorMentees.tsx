"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { gapSentence } from "@/components/GapRadar";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { errorMessage, listProctorMentees, type MenteeFilter, type MenteeRow } from "@/lib/api";
import { discussedLabel, relativeDay } from "@/lib/dates";
import { cn } from "@/lib/utils";

const FILTERS: ReadonlyArray<{ value: MenteeFilter | null; label: string }> = [
  { value: null, label: "All" },
  { value: "shared", label: "Shared" },
  { value: "not_shared", label: "Not shared" },
  { value: "not_discussed_30d", label: "Not discussed in 30 days" },
];

const chip =
  "inline-flex min-h-11 items-center rounded-md border px-3.5 text-sm font-medium " +
  "transition-colors duration-150 motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const nameLink =
  "rounded-sm text-left underline decoration-transparent underline-offset-4 transition-colors duration-150 " +
  "hover:decoration-ink motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const mono = "font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted";

function batch(row: MenteeRow) {
  return `Batch ${row.batch_year ?? "—"}`;
}

/** "Signed in as …" only when the account's name differs from the sheet's. */
export function signedInNote(row: MenteeRow): string | null {
  const d = row.display_name?.trim();
  if (!d || d.toLowerCase() === row.mentee_name.trim().toLowerCase()) return null;
  return `Signed in as ${d}`;
}

function Name({
  row,
  level,
  onOpen,
}: {
  row: MenteeRow;
  level: 2 | 3;
  onOpen?: (id: number) => void;
}) {
  const H = level === 2 ? "h2" : "h3";
  const cls = "break-words font-display text-2xl font-bold leading-[1.05] tracking-[-0.02em] text-ink";
  return (
    <H className={cls}>
      {onOpen ? (
        <button type="button" className={cn(nameLink, "min-h-11")} onClick={() => onOpen(row.mentee_id)}>
          {row.mentee_name}
        </button>
      ) : (
        <Link
          href={`/proctor/${row.mentee_id}${row.shared ? "?shared=1" : ""}`}
          className={cn(nameLink, "inline-flex min-h-11 items-center")}
        >
          {row.mentee_name}
        </Link>
      )}
    </H>
  );
}

function SharedRow({
  row,
  level,
  onOpen,
  action,
}: {
  row: MenteeRow;
  level: 2 | 3;
  onOpen?: (id: number) => void;
  action?: ReactNode;
}) {
  const note = signedInNote(row);
  const role = row.target_role_name;
  const gaps = (row.top_gaps ?? []).slice(0, 3);
  return (
    <Card as="li" className="grid gap-x-10 gap-y-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 space-y-3">
        <div className="space-y-1">
          <FileLabel parts={[batch(row), `Steps ${row.steps_done ?? 0}/${row.steps_total ?? 0}`]} />
          <Name row={row} level={level} onOpen={onOpen} />
          {note && <p className="break-words text-sm text-ink-muted">{note}</p>}
        </div>
        <div className="space-y-0.5">
          <p className={mono}>Aiming for</p>
          <p className="break-words font-medium text-ink">{role ?? "No target yet"}</p>
        </div>
      </div>
      <div className="min-w-0 space-y-2 md:border-l md:border-rule md:pl-8">
        <p className={mono}>Top gaps</p>
        {row.target_note ? (
          <p className="text-sm text-ink">{row.target_note}</p>
        ) : !role ? (
          <p className="text-sm text-ink-muted">Shows once they pick a target role.</p>
        ) : gaps.length === 0 ? (
          <p className="text-sm text-ink-muted">Nothing outstanding: they have or have planned every row.</p>
        ) : (
          <ul className="space-y-1.5">
            {gaps.map((g) => (
              <li key={`${g.list}-${g.key}`} className="flex gap-2.5 text-sm text-ink">
                <span aria-hidden="true" className="mt-[0.6em] h-px w-3 shrink-0 bg-path" />
                <span className="min-w-0 break-words">{gapSentence(g, role)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-rule pt-3 text-sm text-ink-muted md:col-span-2">
        <span>
          {"Last updated their path "}
          {row.last_updated ? (
            <time dateTime={row.last_updated} suppressHydrationWarning>
              {relativeDay(row.last_updated)}
            </time>
          ) : (
            "—"
          )}
        </span>
        <span suppressHydrationWarning>{discussedLabel(row.last_discussed_at)}</span>
      </p>
      {action && <div className="flex flex-wrap items-center gap-2 md:col-span-2">{action}</div>}
    </Card>
  );
}

function HiddenRow({ row, level, onOpen }: { row: MenteeRow; level: 2 | 3; onOpen?: (id: number) => void }) {
  return (
    <Card as="li" className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0 space-y-1">
        <FileLabel parts={[batch(row)]} />
        <Name row={row} level={level} onOpen={onOpen} />
      </div>
      <p className="text-sm text-ink-muted">Not shared yet</p>
    </Card>
  );
}

/**
 * A proctor's mentee list with its filters. Shared rows show what the student
 * shared; the rest show only the sheet's name and batch. `load` and `onOpen`
 * let staff look through a proctor's eyes; without them it is the proctor's own.
 */
export function ProctorMentees({
  initial,
  load = listProctorMentees,
  onOpen,
  action,
  headingLevel = 2,
}: {
  initial: MenteeRow[];
  load?: (filter: MenteeFilter | null) => Promise<MenteeRow[]>;
  onOpen?: (id: number) => void;
  /** Extra controls under a shared row (staff only); `reload` refetches the list with the current filter. */
  action?: (row: MenteeRow, reload: () => Promise<void>) => ReactNode;
  headingLevel?: 2 | 3;
}) {
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState<MenteeFilter | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the newest filter's answer may replace the list.
  const ask = useRef(0);

  async function choose(next: MenteeFilter | null) {
    setFilter(next);
    setError(null);
    setBusy(true);
    const id = ++ask.current;
    try {
      const data = await load(next);
      if (id === ask.current) setRows(data);
    } catch (e) {
      if (id === ask.current) setError(errorMessage(e, "Couldn't load this list — try again."));
    } finally {
      if (id === ask.current) setBusy(false);
    }
  }

  if (initial.length === 0 && filter === null && rows.length === 0) {
    return (
      <EmptyState
        headingLevel={headingLevel}
        title="No mentees on your list yet"
        body="The department adds mentees from the proctor sheet. Ask them if you expected names here."
      />
    );
  }

  const shared = rows.filter((r) => r.shared).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const on = f.value === filter;
            return (
              <button
                key={f.label}
                type="button"
                aria-pressed={on}
                onClick={() => choose(f.value)}
                className={cn(
                  chip,
                  on ? "border-ink bg-ink text-paper" : "border-rule bg-card text-ink hover:bg-paper-deep",
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        <FileLabel
          parts={[`${rows.length} ${rows.length === 1 ? "mentee" : "mentees"}`, `${shared} shared`]}
        />
      </div>

      <FormError>{error}</FormError>
      <p aria-live="polite" className="sr-only">
        {busy ? "Loading…" : ""}
      </p>

      {rows.length === 0 ? (
        <p className="border-t border-rule pt-5 text-ink-muted">Nobody matches this filter.</p>
      ) : (
        <ul aria-busy={busy} className={cn("space-y-3", busy && "opacity-60")}>
          {rows.map((r) =>
            r.shared ? (
              <SharedRow
                key={r.mentee_id}
                row={r}
                level={headingLevel}
                onOpen={onOpen}
                action={action?.(r, () => choose(filter))}
              />
            ) : (
              <HiddenRow key={r.mentee_id} row={r} level={headingLevel} onOpen={onOpen} />
            ),
          )}
        </ul>
      )}
    </div>
  );
}
