"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GapRadar } from "@/components/GapRadar";
import { signedInNote } from "@/components/ProctorMentees";
import { Roadmap } from "@/components/Roadmap";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import {
  errorMessage,
  getProctorMentee,
  markDiscussed,
  notMyMentee,
  type MenteeDetail,
} from "@/lib/api";
import { discussedLabel, relativeDay } from "@/lib/dates";

const backLink =
  "inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-ink underline decoration-rule " +
  "underline-offset-4 transition-colors duration-150 hover:decoration-ink motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function Block({ title, level, children }: { title: string; level: 2 | 4; children: ReactNode }) {
  const H = level === 2 ? "h2" : "h4";
  return (
    <section className="min-w-0 space-y-4 border-t border-rule pt-6">
      <H className="font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink">{title}</H>
      {children}
    </section>
  );
}

/**
 * One mentee, read-only: what they shared (target, Gap Radar, roadmap) or only
 * their sheet name and batch. The proctor can mark a discussion or say the
 * linked account isn't their mentee; staff (mode "staff") can only look.
 * `expectShared`: the list showed them as sharing, so a hidden answer means
 * they have just stopped.
 */
export function ProctorMenteeDetail({
  initial,
  mode,
  expectShared = false,
  headingLevel = 1,
  back,
  focusOnOpen = false,
}: {
  initial: MenteeDetail;
  mode: "proctor" | "staff";
  expectShared?: boolean;
  headingLevel?: 1 | 3;
  /** Staff: the way back to the list (proctors get a link to /proctor). */
  back?: ReactNode;
  /** Move focus to the name when shown (staff open it in place of the list). */
  focusOnOpen?: boolean;
}) {
  const [detail, setDetail] = useState(initial);
  const [stopped, setStopped] = useState(expectShared && !initial.row.shared);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { row, radar, roadmap } = detail;
  const id = row.mentee_id;
  const proctor = mode === "proctor";
  const note = signedInNote(row);
  const H = headingLevel === 1 ? "h1" : "h3";
  const sub = headingLevel === 1 ? 2 : 4;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnOpen) headingRef.current?.focus();
  }, [focusOnOpen]);

  async function onDiscussed() {
    setBusy(true);
    setError(null);
    try {
      await markDiscussed(id);
    } catch (e) {
      setError(errorMessage(e, "Couldn't save that — try again."));
      setBusy(false);
      return;
    }
    const today = new Date().toISOString();
    setDetail((d) => ({ ...d, row: { ...d.row, last_discussed_at: today } }));
    setBusy(false);
    // Re-read what they share: a withdrawal since the page loaded hides it now.
    try {
      const fresh = await getProctorMentee(id);
      if (row.shared && !fresh.row.shared) setStopped(true);
      setDetail({ ...fresh, row: { ...fresh.row, last_discussed_at: fresh.row.last_discussed_at ?? today } });
    } catch {
      // Keep what is on screen; the next visit re-reads it.
    }
  }

  async function onRemove() {
    setArmed(false);
    setBusy(true);
    setError(null);
    try {
      await notMyMentee(id);
      setRemoved(true);
    } catch (e) {
      setError(errorMessage(e, "Couldn't remove this — try again."));
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="min-w-0 space-y-3">
      <FileLabel parts={["Mentee", `Batch ${row.batch_year ?? "—"}`]} />
      <H
        ref={headingRef}
        tabIndex={focusOnOpen ? -1 : undefined}
        className={
          headingLevel === 1
            ? "break-words font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-6xl"
            : "break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink outline-none"
        }
      >
        {row.mentee_name}
      </H>
      {note && !removed && row.shared && <p className="break-words text-lg text-ink-muted">{note}</p>}
    </header>
  );

  const backEl = proctor ? (
    <Link href="/proctor" className={backLink}>
      <span aria-hidden="true">←</span>
      All your mentees
    </Link>
  ) : (
    back
  );

  if (removed) {
    return (
      <div className="space-y-8">
        {backEl}
        {header}
        <Card>
          <p role="status" className="max-w-[60ch] text-ink">
            {`Removed. This account is no longer linked to ${row.mentee_name} on your list, and you won't see its path. Ask the department if this was a mistake.`}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <div className="space-y-6">
        {backEl}
        {header}
      </div>

      <Card className="space-y-4">
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
          {row.shared && (
            <>
              <span className="font-medium text-ink">{`Steps ${row.steps_done ?? 0}/${row.steps_total ?? 0}`}</span>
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
            </>
          )}
          <span suppressHydrationWarning className={proctor ? "font-medium text-ink" : undefined}>
            {discussedLabel(row.last_discussed_at)}
          </span>
        </p>
        {proctor && (
          <div className="flex flex-col gap-3 border-t border-rule pt-4 sm:flex-row sm:flex-wrap sm:items-center">
            <Button onClick={onDiscussed} disabled={busy} className="w-full sm:w-auto">
              Mark as discussed
            </Button>
            {row.shared && (
              <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row sm:items-center [&>button]:w-full sm:[&>button]:w-auto">
                <InlineConfirm
                  label="Not my mentee"
                  verb="Remove"
                  verbing="removing"
                  armed={armed}
                  disabled={busy}
                  onArm={() => setArmed(true)}
                  onCancel={() => setArmed(false)}
                  onConfirm={onRemove}
                />
              </div>
            )}
          </div>
        )}
        {proctor && armed && (
          <p className="max-w-[60ch] text-sm text-ink-muted">
            {`The student account linked to ${row.mentee_name} will be unlinked from your list and you won't see its path. The name stays on your sheet.`}
          </p>
        )}
        <FormError>{error}</FormError>
      </Card>

      {!row.shared ? (
        <Card className="space-y-1">
          <p className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            {stopped ? "This student has stopped sharing." : "Not shared yet"}
          </p>
          <p className="max-w-[60ch] text-ink-muted">
            {stopped
              ? "Their path is hidden from you now. Their name and batch stay on your list from the proctor sheet."
              : "Students choose whether to share their path with their proctor from their own profile."}
          </p>
        </Card>
      ) : (
        <>
          <Card
            label={
              <FileLabel
                parts={
                  row.target_role_name
                    ? ["Aiming for", radar?.cohort_size != null ? `N=${radar.cohort_size}` : "N<5"]
                    : ["Aiming for"]
                }
              />
            }
            className="space-y-2"
          >
            <p className="break-words font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink">
              {row.target_role_name ?? "No target yet"}
            </p>
            {row.target_note && <p className="text-ink">{row.target_note}</p>}
          </Card>
          {radar && radar.target_role_key !== null && radar.available && (
            <Block title="What seniors had" level={sub}>
              <p className="max-w-[60ch] text-ink-muted">
                {`From the ${radar.target_role_name ?? "role"} page: what seniors who reached it did along the way, marked against this student's record.`}
              </p>
              <GapRadar radar={radar} readOnly />
            </Block>
          )}
          <Block title="Their roadmap" level={sub}>
            <Roadmap steps={roadmap ?? []} readOnly />
          </Block>
        </>
      )}
    </div>
  );
}
