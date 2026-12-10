"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  fileNames,
  ImportPicker,
  ImportProblems,
  importH3 as h3,
  rowsWord,
  textLink,
  useStagedImport,
} from "@/components/ImportParts";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { Stat } from "@/components/ui/Stat";
import {
  commitImport,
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
  return <ImportProblems errors={data.errors} id={id} />;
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
  const imp = useStagedImport(previewImport, "import-files");
  const { preview, busy, error } = imp;
  const [result, setResult] = useState<{ data: ImportPreview; names: string } | null>(null);

  const rows = preview ? preview.data.new + preview.data.updated : 0;

  function onCommit() {
    if (rows === 0) return;
    void imp.runCommit(
      commitImport,
      (data, sent) => {
        setResult({ data, names: fileNames(sent) });
        imp.reset();
        router.refresh();
      },
      "The import didn't go through — nothing was saved. Try again.",
    );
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
        <ImportPicker
          inputId="import-files"
          label="Spreadsheet (.xlsx or .csv)"
          multiple
          hint="One .xlsx, or people.csv with events.csv. Preview saves nothing."
          busy={busy !== null}
          hasFiles={imp.files.length > 0}
          onPick={(fs) => {
            imp.choose(fs);
            setResult(null);
          }}
          onPreview={() => {
            setResult(null);
            void imp.runPreview("Couldn't read that file — try again.");
          }}
          importLabel={preview ? `Import ${rowsWord(rows)}` : "Import rows"}
          importDisabled={!preview || rows === 0}
          onImport={onCommit}
        />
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
