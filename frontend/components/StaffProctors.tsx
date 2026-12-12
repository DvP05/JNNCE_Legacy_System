"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fileNames,
  ImportPicker,
  ImportProblems,
  rowsWord,
  textLink,
  useStagedImport,
} from "@/components/ImportParts";
import { ProctorMentees } from "@/components/ProctorMentees";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import { Stat } from "@/components/ui/Stat";
import {
  clearProctorBlock,
  commitProctorImport,
  errorMessage,
  listProctorBlocks,
  previewProctorImport,
  proctorTemplateUrl,
  releaseTypedUsn,
  staffProctorMentee,
  staffProctorView,
  type MenteeDetail,
  type MenteeFilter,
  type MenteeRow,
  type ProctorBlockOut,
  type ProctorImportResult,
  type ProctorSummary,
} from "@/lib/api";

// The radar and roadmap only load when staff open a mentee. The chunk is
// fetched as soon as a proctor is picked, so opening a mentee doesn't flash.
const loadDetail = () => import("@/components/ProctorMenteeDetail").then((m) => m.ProctorMenteeDetail);
const ProctorMenteeDetail = dynamic(loadDetail, {
  loading: () => <p className="py-6 text-ink-muted">Opening the mentee…</p>,
});

const FIX_FIRST = "Fix the errors before importing.";

function Counts({ data, label }: { data: ProctorImportResult; label: string }) {
  const items: [string, number][] = [
    ["Proctors", data.proctors],
    ["Mentees", data.mentees],
    ["Matched students", data.matched_students],
    ["Erased — skipped", data.skipped_erased],
  ];
  return (
    <ul aria-label={label} className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
      {items.map(([name, value]) => (
        <li key={name} className="min-w-0">
          <Stat size="sm" value={value} label={name} />
        </li>
      ))}
    </ul>
  );
}

function ProctorImport() {
  const router = useRouter();
  const imp = useStagedImport(previewProctorImport, "proctor-files");
  const { preview, busy } = imp;
  const [done, setDone] = useState<{ data: ProctorImportResult; names: string } | null>(null);
  const rows = preview?.data.mentees ?? 0;
  const blocked = (preview?.data.errors.length ?? 0) > 0;

  function onCommit() {
    if (!preview || rows === 0 || blocked) return;
    void imp.runCommit(
      commitProctorImport,
      (data, sent) => {
        if (!data.committed) {
          // Refused: nothing was saved. Keep the same files, show the new problems.
          imp.setPreview({ data, files: sent });
          imp.setError(FIX_FIRST);
          return;
        }
        setDone({ data, names: fileNames(sent) });
        imp.reset();
        router.refresh();
      },
      "The import didn't go through — nothing was saved. Try again.",
    );
  }

  return (
    <div className="space-y-6">
      <Card label={<FileLabel parts={["Step 1", "Fill in the proctor sheet"]} />}>
        <p className="max-w-[60ch] text-sm text-ink-muted">
          One row per mentee: the proctor&apos;s email and name, then the mentee&apos;s USN, name and
          batch. A proctor signs in with that email to see their list. USNs stay with staff.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <a
            href={proctorTemplateUrl("proctors.csv")}
            download
            className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}
          >
            Download template (.csv)
          </a>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
            Sample with fake names:
            <a href={proctorTemplateUrl("sample-proctors.csv")} download className={textLink}>
              sample-proctors.csv
            </a>
          </p>
        </div>
      </Card>

      <Card label={<FileLabel parts={["Step 2", "Preview, then import"]} />}>
        <ImportPicker
          inputId="proctor-files"
          label="Proctor sheet (.xlsx or .csv)"
          hint="The whole department on one sheet: it replaces the current one, and proctors left off it are removed. Discussion dates carry over. Preview saves nothing."
          busy={busy !== null}
          hasFiles={imp.files.length > 0}
          onPick={(fs) => {
            imp.choose(fs);
            setDone(null);
          }}
          onPreview={() => {
            setDone(null);
            void imp.runPreview("Couldn't read that file — try again.");
          }}
          importLabel={preview ? `Import ${rowsWord(rows)}` : "Import rows"}
          importDisabled={!preview || rows === 0 || blocked}
          onImport={onCommit}
          below={
            blocked && imp.error !== FIX_FIRST ? <p className="text-sm text-ink-muted">{FIX_FIRST}</p> : null
          }
        />
        <FormError className="mt-4">{imp.error}</FormError>
        <p aria-live="polite" className="sr-only">
          {busy === "preview" ? "Reading the file…" : busy === "commit" ? "Importing…" : ""}
        </p>

        {preview && (
          <div className="mt-6 space-y-8 border-t border-rule pt-5">
            <div className="space-y-4">
              <FileLabel parts={["Preview", fileNames(preview.files)]} />
              <Counts data={preview.data} label="Preview counts" />
            </div>
            <ImportProblems
              errors={preview.data.errors}
              id="proctor-problems-h"
              intro="Nothing is imported while any row has a problem. Fix them in the sheet and preview again."
            />
          </div>
        )}

        {done && (
          <div className="mt-6 space-y-5 border-t border-rule pt-5">
            <p role="status" className="font-medium text-ink">
              {`Imported ${done.names}. Proctors see their lists the next time they open the Proctor page.`}
            </p>
            <Counts data={done.data} label="Import counts" />
          </div>
        )}
      </Card>
    </div>
  );
}

/** Students this proctor marked "Not my mentee". Clearing one lets them match the sheet again. */
function ProctorBlocks({ proctorId }: { proctorId: number }) {
  const [blocks, setBlocks] = useState<ProctorBlockOut[] | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBlocks(await listProctorBlocks(proctorId));
    } catch (e) {
      setError(errorMessage(e, "Couldn't load the blocks — try again."));
    }
  }, [proctorId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function clear(b: ProctorBlockOut) {
    setArmed(null);
    setBusy(true);
    setError(null);
    try {
      await clearProctorBlock(proctorId, b.person_id);
      await load();
    } catch (e) {
      setError(errorMessage(e, "Couldn't clear this block — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-3 border-t border-rule pt-5">
      <h4 id={`blocks-h-${proctorId}`} className="font-display text-xl font-bold tracking-[-0.02em] text-ink">
        Not-my-mentee blocks
      </h4>
      <p className="max-w-[60ch] text-sm text-ink-muted">
        Students this proctor said aren&apos;t theirs. Clear one if it was a mistake: they match the sheet again.
      </p>
      <FormError>{error}</FormError>
      {blocks === null ? null : blocks.length === 0 ? (
        <p className="text-ink-muted">No blocks.</p>
      ) : (
        <ul aria-label="Blocks" className="divide-y divide-rule border-y border-rule">
          {blocks.map((b) => (
            <li
              key={b.person_id}
              className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="min-w-0 break-words font-medium text-ink">{b.display_name}</span>
              <div className="flex flex-wrap gap-2">
                <InlineConfirm
                  subject={b.display_name}
                  verb="Clear"
                  verbing="clearing"
                  armed={armed === b.person_id}
                  disabled={busy}
                  onArm={() => setArmed(b.person_id)}
                  onCancel={() => setArmed(null)}
                  onConfirm={() => void clear(b)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Frees the USN a sharing mentee typed, once it matches the sheet's own, so the sheet's can attach. */
function ReleaseUsn({
  proctorId,
  row,
  reload,
}: {
  proctorId: number;
  row: MenteeRow;
  reload: () => Promise<void>;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!row.typed_usn_match) return null;

  async function release() {
    setArmed(false);
    setBusy(true);
    setError(null);
    try {
      await releaseTypedUsn(proctorId, row.mentee_id);
      await reload();
    } catch (e) {
      setError(errorMessage(e, "Couldn't release this USN — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="w-full text-sm text-ink-muted">
        Matched by a USN the student typed. If it isn&apos;t theirs, release it: they drop off this list and
        must enter their USN again.
      </p>
      <InlineConfirm
        subject={row.mentee_name}
        verb="Release"
        verbing="releasing"
        armed={armed}
        disabled={busy}
        onArm={() => setArmed(true)}
        onCancel={() => setArmed(false)}
        onConfirm={() => void release()}
      />
      <FormError className="w-full">{error}</FormError>
    </>
  );
}

/** Pick a proctor and see exactly what they see, read-only. */
function ProctorLens({ proctors }: { proctors: ProctorSummary[] }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [rows, setRows] = useState<MenteeRow[] | null>(null);
  const [open, setOpen] = useState<MenteeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ask = useRef(0);
  const listTop = useRef<HTMLDivElement>(null);

  // After an import refreshes the page, a proctor that no longer exists is dropped.
  useEffect(() => {
    if (chosen !== null && !proctors.some((p) => p.id === chosen)) {
      setChosen(null);
      setRows(null);
      setOpen(null);
    }
  }, [proctors, chosen]);

  const proctor = proctors.find((p) => p.id === chosen) ?? null;

  async function pick(id: number | null) {
    const n = ++ask.current;
    setChosen(id);
    setRows(null);
    setOpen(null);
    setError(null);
    if (id === null) return;
    void loadDetail();
    setBusy(true);
    try {
      const data = await staffProctorView(id, null);
      if (n === ask.current) setRows(data);
    } catch (e) {
      if (n === ask.current) setError(errorMessage(e, "Couldn't load this proctor's list — try again."));
    } finally {
      if (n === ask.current) setBusy(false);
    }
  }

  async function openMentee(menteeId: number) {
    if (chosen === null) return;
    const n = ++ask.current;
    setError(null);
    setBusy(true);
    try {
      const data = await staffProctorMentee(chosen, menteeId);
      if (n === ask.current) setOpen(data);
    } catch (e) {
      if (n === ask.current) setError(errorMessage(e, "Couldn't open this mentee — try again."));
    } finally {
      if (n === ask.current) setBusy(false);
    }
  }

  if (proctors.length === 0) {
    return (
      <p className="text-ink-muted">
        No proctors yet. Import the proctor sheet above and each proctor&apos;s list shows here.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <Field
        as="select"
        id="proctor-pick"
        label="Proctor"
        hint="Shows exactly what that proctor sees. You can't mark discussions for them."
        value={chosen ?? ""}
        onChange={(e) => void pick(e.target.value ? Number(e.target.value) : null)}
        className="max-w-md"
      >
        <option value="">Choose a proctor</option>
        {proctors.map((p) => (
          <option key={p.id} value={p.id}>
            {`${p.name} — ${p.mentees} ${p.mentees === 1 ? "mentee" : "mentees"}`}
          </option>
        ))}
      </Field>

      <FormError>{error}</FormError>
      <p aria-live="polite" className="sr-only">
        {busy ? "Loading…" : ""}
      </p>

      {proctor && open && (
        <div className="border-t border-rule pt-4">
          <ProctorMenteeDetail
            initial={open}
            mode="staff"
            headingLevel={3}
            focusOnOpen
            back={
              <Button
                variant="ghost"
                className="-ml-3"
                onClick={() => {
                  setOpen(null);
                  requestAnimationFrame(() => listTop.current?.focus());
                }}
              >
                {`Back to ${proctor.name}'s list`}
              </Button>
            }
          />
        </div>
      )}

      {proctor && rows && (
        // Hidden, not unmounted, while a mentee is open: the filter survives Back.
        <div ref={listTop} tabIndex={-1} hidden={open !== null} className="space-y-6 outline-none">
          <div className="space-y-4">
            <FileLabel parts={[proctor.name, proctor.email]} />
            <ProctorMentees
              key={proctor.id}
              initial={rows}
              headingLevel={3}
              load={(f: MenteeFilter | null) => staffProctorView(proctor.id, f)}
              onOpen={(id) => void openMentee(id)}
              action={(r, reload) => (
                <ReleaseUsn key={r.mentee_id} proctorId={proctor.id} row={r} reload={reload} />
              )}
            />
          </div>
          <ProctorBlocks key={proctor.id} proctorId={proctor.id} />
        </div>
      )}
    </div>
  );
}

/** Staff section 07: the proctor sheet import and a read-only look at each proctor's list. */
export function StaffProctors({ proctors }: { proctors: ProctorSummary[] }) {
  return (
    <div className="space-y-10">
      <ProctorImport />
      <div className="space-y-4">
        <h3 className="font-display text-2xl font-bold leading-[0.95] tracking-[-0.02em] text-ink">
          See a proctor&apos;s list
        </h3>
        <ProctorLens proctors={proctors} />
      </div>
    </div>
  );
}
