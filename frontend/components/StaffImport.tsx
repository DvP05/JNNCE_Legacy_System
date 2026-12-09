"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { Stat } from "@/components/ui/Stat";
import { stackTable as t } from "@/components/ui/stackTable";
import {
  commitImport,
  errorMessage,
  importTemplateUrl,
  previewImport,
  type ImportPreview,
  type ImportTemplate,
} from "@/lib/api";

const KIND_LABEL: Record<string, string> = {
  course: "Courses",
  skill: "Skills",
  company: "Companies",
  role: "Roles",
  project_domain: "Project areas",
  honor_type: "Honours",
  certification: "Certifications",
  program: "Programmes",
};

const textLink =
  "inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-ink underline decoration-rule " +
  "underline-offset-4 transition-colors duration-150 hover:decoration-ink motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const h3 = "font-display text-xl font-bold tracking-[-0.02em] text-ink";

function rowsWord(n: number): string {
  return n === 1 ? "1 row" : `${n} rows`;
}

function TemplateLink({ name, children }: { name: ImportTemplate; children: string }) {
  return (
    <a href={importTemplateUrl(name)} download className={textLink}>
      {children}
    </a>
  );
}

function Counts({ data }: { data: ImportPreview }) {
  const items: [string, number][] = [
    ["New", data.new],
    ["Updated", data.updated],
    ["Unchanged", data.unchanged],
    ["Claimed — skipped", data.skipped_claimed],
    ["Erased — skipped", data.skipped_erased],
    ["Held back (fix errors)", data.skipped_errors],
  ];
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
      {items.map(([label, value]) => (
        <li key={label} className="min-w-0">
          <Stat size="sm" value={value} label={label} />
        </li>
      ))}
    </ul>
  );
}

function Problems({ data, id }: { data: ImportPreview; id: string }) {
  if (data.errors.length === 0) return null;
  return (
    <div className="min-w-0 space-y-3">
      <h3 id={id} className={h3}>
        {`Problems to fix (${data.errors.length})`}
      </h3>
      <p className="text-sm text-ink-muted">
        Rows with a problem are held back. Fix them in the spreadsheet and preview again.
      </p>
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
          {data.errors.map((e, i) => (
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

function NewNames({ data }: { data: ImportPreview }) {
  const kinds = Object.entries(data.new_vocabulary).filter(([, names]) => names.length > 0);
  if (kinds.length === 0) return null;
  return (
    <div className="min-w-0 space-y-3">
      <h3 className={h3}>New names this import will add</h3>
      <p className="text-sm text-ink-muted">
        Check the spelling: once imported, these show up in search and on role pages.
      </p>
      <dl className="space-y-3">
        {kinds.map(([kind, names]) => (
          <div key={kind} className="min-w-0 border-t border-rule pt-3">
            <dt>
              <FileLabel parts={[KIND_LABEL[kind] ?? kind, names.length]} />
            </dt>
            <dd className="mt-1.5 break-words text-sm text-ink">
              <ul className="flex flex-wrap gap-x-1">
                {names.map((n) => (
                  <li key={n} className="after:content-[','] last:after:content-none">
                    {n}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function StaffImport() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  // The preview keeps the exact files it was made from: commit sends those, never newer picks.
  const [preview, setPreview] = useState<{ data: ImportPreview; files: File[] } | null>(null);
  // Bumped on every file pick; a preview response for an older pick is dropped.
  const pick = useRef(0);
  const [result, setResult] = useState<{ data: ImportPreview; names: string } | null>(null);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows = preview ? preview.data.new + preview.data.updated : 0;
  const fileNames = (fs: File[]) => fs.map((f) => f.name).join(", ");

  async function onPreview(e: FormEvent) {
    e.preventDefault();
    if (files.length === 0) return;
    setBusy("preview");
    setError(null);
    setResult(null);
    const sent = files;
    const id = pick.current;
    try {
      const data = await previewImport(sent);
      if (id === pick.current) setPreview({ data, files: sent });
    } catch (err) {
      if (id === pick.current) setError(errorMessage(err, "Couldn't read that file — try again."));
    } finally {
      setBusy(null);
    }
  }

  async function onCommit() {
    if (!preview || rows === 0) return;
    setBusy("commit");
    setError(null);
    const sent = preview.files;
    try {
      const data = await commitImport(sent);
      setResult({ data, names: fileNames(sent) });
      setPreview(null);
      setFiles([]);
      const input = document.getElementById("import-files") as HTMLInputElement | null;
      if (input) input.value = "";
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "The import didn't go through — nothing was saved. Try again."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card label={<FileLabel parts={["Step 1", "Fill in the template"]} />}>
        <p className="max-w-[60ch] text-sm text-ink-muted">
          One row per graduate on the People sheet, one row per course, internship, job or
          outcome on the Events sheet. USN and email stay with staff and are never shown
          publicly.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <a
            href={importTemplateUrl("legacy-import-template.xlsx")}
            download
            className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}
          >
            Download template (.xlsx)
          </a>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
            CSV instead:
            <TemplateLink name="people.csv">people.csv</TemplateLink>
            <TemplateLink name="events.csv">events.csv</TemplateLink>
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
            Sample with fake names:
            <TemplateLink name="sample-people.csv">people</TemplateLink>
            <TemplateLink name="sample-events.csv">events</TemplateLink>
          </p>
        </div>
      </Card>

      <Card label={<FileLabel parts={["Step 2", "Preview, then import"]} />}>
        <form onSubmit={onPreview} className="space-y-4">
          <Field
            id="import-files"
            type="file"
            label="Spreadsheet (.xlsx or .csv)"
            accept=".xlsx,.csv"
            multiple
            hint="One .xlsx, or people.csv with events.csv. Preview saves nothing."
            disabled={busy !== null}
            onChange={(e) => {
              pick.current += 1;
              setFiles(Array.from(e.currentTarget.files ?? []));
              setPreview(null);
              setResult(null);
              setError(null);
            }}
            className="max-w-xl"
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button
              type="submit"
              variant="secondary"
              disabled={files.length === 0 || busy !== null}
              className="w-full sm:w-auto"
            >
              Preview
            </Button>
            <Button
              onClick={onCommit}
              disabled={!preview || rows === 0 || busy !== null}
              className="w-full sm:w-auto"
            >
              {preview ? `Import ${rowsWord(rows)}` : "Import rows"}
            </Button>
          </div>
        </form>
        <FormError className="mt-4">{error}</FormError>
        <p aria-live="polite" className="sr-only">
          {busy === "preview" ? "Reading the file…" : busy === "commit" ? "Importing…" : ""}
        </p>

        {preview && (
          <div className="mt-6 space-y-8 border-t border-rule pt-5">
            <div className="space-y-4">
              <FileLabel parts={["Preview", fileNames(preview.files)]} />
              <Counts data={preview.data} />
            </div>
            <Problems data={preview.data} id="import-problems-h" />
            <NewNames data={preview.data} />
          </div>
        )}

        {result && (
          <div className="mt-6 space-y-5 border-t border-rule pt-5">
            <p role="status" className="font-medium text-ink">
              {`Imported ${result.names}. New people count only in anonymous totals until they claim.`}
            </p>
            <Counts data={result.data} />
            <Problems data={result.data} id="import-result-problems-h" />
          </div>
        )}
      </Card>
    </div>
  );
}
