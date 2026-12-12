"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PENDING_LOCKED } from "@/components/ClaimPendingNotice";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import {
  deleteLetter,
  errorMessage,
  writeLetter,
  type LetterStatus,
  type MyLetter,
  type RoleOption,
} from "@/lib/api";
import { PILOT_BRANCH } from "@/lib/branches";
import { cn } from "@/lib/utils";

const MAX = 1200;
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];
const BADGE: Record<LetterStatus, { text: string; tone: BadgeTone }> = {
  pending: { text: "Pending", tone: "warning" },
  published: { text: "Published", tone: "success" },
  rejected: { text: "Rejected", tone: "danger" },
};

/** The /me letters section: write a time-capsule letter for juniors, and see where yours stand. */
export function YourLetters({
  roles,
  mine,
  batchYear,
  pending = false,
}: {
  roles: RoleOption[];
  mine: MyLetter[];
  batchYear?: number;
  pending?: boolean;
}) {
  const router = useRouter();
  const [role, setRole] = useState(roles[0]?.role_key ?? "");
  const [sem, setSem] = useState(1);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [armed, setArmed] = useState<number | null>(null);

  const n = body.trim().length;
  const canSubmit = !pending && !busy && role !== "" && n >= 1 && n <= MAX;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await writeLetter(role, sem, body.trim());
      setBody("");
      setSent(true);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't send this — try again."));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: number) {
    setArmed(null);
    setError(null);
    try {
      await deleteLetter(id);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete this — try again."));
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {pending && <p className="text-sm text-ink-muted">{PENDING_LOCKED}</p>}
          <fieldset disabled={pending} className="min-w-0 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field as="select" id="lt-role" label="Role for this letter" value={role} onChange={(e) => setRole(e.target.value)}>
                {roles.map((r) => (
                  <option key={r.role_key} value={r.role_key}>
                    {r.role_name}
                  </option>
                ))}
              </Field>
              <Field
                as="select"
                id="lt-sem"
                label="Opens in semester"
                value={sem}
                onChange={(e) => setSem(Number(e.target.value))}
              >
                {SEMESTERS.map((s) => (
                  <option key={s} value={s}>
                    {`Semester ${s}`}
                  </option>
                ))}
              </Field>
            </div>
            <div>
              <Field
                as="textarea"
                id="lt-body"
                label="Your letter"
                rows={6}
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  setSent(false);
                }}
                hint="Write to a junior who reaches that semester. It stays locked until then, and staff review it first. You can have 3 at a time."
              />
              <p className="mt-1.5 text-sm text-ink-muted">
                {`Letters show your name if your profile is public. Otherwise they read "A ${PILOT_BRANCH.short} senior, Class of ${batchYear ?? "your year"}".`}
              </p>
              <p
                className={cn(
                  "mt-1.5 font-mono text-xs font-medium tabular-nums tracking-[0.06em]",
                  n > MAX ? "text-danger-ink" : "text-ink-muted",
                )}
              >
                {`${n}/${MAX}`}
              </p>
            </div>
            <FormError>{error}</FormError>
            {sent && (
              <p role="status" className="text-sm font-medium text-ink">
                Sent for review
              </p>
            )}
            <Button type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
              Send letter for review
            </Button>
          </fieldset>
        </form>
      </Card>
      {mine.length > 0 && (
        <ul className="space-y-3">
          {mine.map((x) => (
            <Card as="li" key={x.id} label={<FileLabel parts={[`Opens in Sem ${x.open_semester}`]} />}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words font-medium text-ink">{x.role_name}</span>
                <Badge tone={BADGE[x.status].tone}>{BADGE[x.status].text}</Badge>
              </div>
              <p className="mt-3 whitespace-pre-line break-words text-sm text-ink">{x.body}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <InlineConfirm
                  subject={x.role_name}
                  armed={armed === x.id}
                  disabled={pending}
                  onArm={() => setArmed(x.id)}
                  onCancel={() => setArmed(null)}
                  onConfirm={() => onDelete(x.id)}
                />
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
