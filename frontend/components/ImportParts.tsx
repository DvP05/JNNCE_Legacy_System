"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { stackTable as t } from "@/components/ui/stackTable";
import { errorMessage, type RowError } from "@/lib/api";

/** Pieces shared by the staff spreadsheet imports (graduates, proctor sheet). */

export const textLink =
  "inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-ink underline decoration-rule " +
  "underline-offset-4 transition-colors duration-150 hover:decoration-ink motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export const importH3 = "font-display text-xl font-bold tracking-[-0.02em] text-ink";

export function rowsWord(n: number): string {
  return n === 1 ? "1 row" : `${n} rows`;
}

export function fileNames(fs: File[]): string {
  return fs.map((f) => f.name).join(", ");
}

/** The row errors as a ledger table that stacks below 640px. */
export function ImportProblems({
  errors,
  id,
  intro = "Rows with a problem are held back. Fix them in the spreadsheet and preview again.",
}: {
  errors: RowError[];
  id: string;
  intro?: string;
}) {
  if (errors.length === 0) return null;
  return (
    <div className="min-w-0 space-y-3">
      <h3 id={id} className={importH3}>
        {`Problems to fix (${errors.length})`}
      </h3>
      <p className="text-sm text-ink-muted">{intro}</p>
      <table aria-labelledby={id} className={t.table}>
        <thead className={t.thead}>
          <tr className="border-b border-rule">
            <th scope="col" className={t.th}>Sheet</th>
            <th scope="col" className={t.th}>Row</th>
            <th scope="col" className={t.th}>Column</th>
            <th scope="col" className={t.th}>Problem</th>
          </tr>
        </thead>
        <tbody className={t.tbody}>
          {errors.map((e, i) => (
            <tr key={`${e.sheet}-${e.row}-${i}`} className={t.tr}>
              <td data-label="Sheet" className={t.td}>{e.sheet}</td>
              <td data-label="Row" className={`${t.td} tabular-nums`}>{e.row}</td>
              <td data-label="Column" className={`${t.td} break-all font-mono text-xs`}>
                {e.column ?? "—"}
              </td>
              <td data-label="Problem" className={`${t.td} break-words`}>{e.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Pick files → preview → commit. The preview keeps the exact files it was made
 * from, and commit sends those, never a newer pick. A preview answer for an
 * older pick is dropped.
 */
export function useStagedImport<T>(previewFn: (files: File[]) => Promise<T>, inputId: string) {
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<{ data: T; files: File[] } | null>(null);
  // Bumped on every file pick; a preview response for an older pick is dropped.
  const pick = useRef(0);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function choose(next: File[]) {
    pick.current += 1;
    setFiles(next);
    setPreview(null);
    setError(null);
  }

  async function runPreview(fallback: string) {
    if (files.length === 0) return;
    setBusy("preview");
    setError(null);
    const sent = files;
    const id = pick.current;
    try {
      const data = await previewFn(sent);
      if (id === pick.current) setPreview({ data, files: sent });
    } catch (err) {
      if (id === pick.current) setError(errorMessage(err, fallback));
    } finally {
      setBusy(null);
    }
  }

  /** Sends the previewed files; `onResult` decides what the answer means. */
  async function runCommit<R>(
    commitFn: (files: File[]) => Promise<R>,
    onResult: (result: R, sent: File[]) => void,
    fallback: string,
  ) {
    if (!preview) return;
    setBusy("commit");
    setError(null);
    const sent = preview.files;
    try {
      onResult(await commitFn(sent), sent);
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(null);
    }
  }

  /** After a successful commit: forget the files and empty the input. */
  function reset() {
    setPreview(null);
    setFiles([]);
    const input = document.getElementById(inputId) as HTMLInputElement | null;
    if (input) input.value = "";
  }

  return { files, choose, preview, setPreview, busy, error, setError, runPreview, runCommit, reset };
}

/** File input + Preview + Import. The input is locked while either runs. */
export function ImportPicker({
  inputId,
  label,
  hint,
  multiple = false,
  busy,
  hasFiles,
  onPick,
  onPreview,
  importLabel,
  importDisabled,
  onImport,
  below,
}: {
  inputId: string;
  label: string;
  hint: string;
  multiple?: boolean;
  busy: boolean;
  hasFiles: boolean;
  onPick: (files: File[]) => void;
  onPreview: () => void;
  importLabel: string;
  importDisabled: boolean;
  onImport: () => void;
  below?: ReactNode;
}) {
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onPreview();
      }}
      className="space-y-4"
    >
      <Field
        id={inputId}
        type="file"
        label={label}
        accept=".xlsx,.csv"
        multiple={multiple}
        hint={hint}
        disabled={busy}
        onChange={(e) => onPick(Array.from(e.currentTarget.files ?? []))}
        className="max-w-xl"
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button type="submit" variant="secondary" disabled={!hasFiles || busy} className="w-full sm:w-auto">
          Preview
        </Button>
        <Button onClick={onImport} disabled={importDisabled || busy} className="w-full sm:w-auto">
          {importLabel}
        </Button>
      </div>
      {below}
    </form>
  );
}
