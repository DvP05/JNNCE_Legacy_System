"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PENDING_LOCKED } from "@/components/ClaimPendingNotice";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import {
  deleteExplainer,
  errorMessage,
  writeExplainer,
  type ExplainerStatus,
  type MyExplainer,
  type RoleOption,
} from "@/lib/api";
import { cn } from "@/lib/utils";

const MIN = 80;
const MAX = 1500;
const BADGE: Record<ExplainerStatus, { text: string; tone: BadgeTone }> = {
  pending: { text: "Pending review", tone: "warning" },
  published: { text: "Published", tone: "success" },
  rejected: { text: "Not published", tone: "danger" },
};

export function ExplainerForm({
  roles,
  mine,
  batchYear,
  pending = false,
}: {
  roles: RoleOption[];
  mine: MyExplainer[];
  batchYear?: number;
  pending?: boolean;
}) {
  const router = useRouter();
  const [role, setRole] = useState(roles[0]?.role_key ?? "");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [armed, setArmed] = useState<number | null>(null);

  const n = body.trim().length;
  const canSubmit = !pending && !busy && role !== "" && n >= MIN && n <= MAX;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await writeExplainer(role, body.trim());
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
      await deleteExplainer(id);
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
          <Field
            as="select"
            id="ex-role"
            label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {roles.map((r) => (
              <option key={r.role_key} value={r.role_key}>
                {r.role_name}
              </option>
            ))}
          </Field>
          <div>
            <Field
              as="textarea"
              id="ex-body"
              label="Your day"
              rows={6}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setSent(false);
              }}
              hint={`Write ${MIN}–${MAX} characters about what a typical day looks like. Staff review it before it appears.`}
            />
            <p
              className={cn(
                "mt-1.5 font-mono text-xs font-medium tabular-nums tracking-[0.06em]",
                n > MAX ? "text-danger-ink" : "text-ink-muted",
              )}
            >
              {`${n} / ${MAX}`}
            </p>
            <p className="mt-3 max-w-[60ch] text-sm text-ink-muted">
              {`Shown with your name if your profile is public, otherwise as "A ${batchYear ?? "{your batch year}"} graduate". On roles with fewer than 5 seniors, only notes from public profiles are shown.`}
            </p>
          </div>
          <FormError>{error}</FormError>
          {sent && (
            <p role="status" className="text-sm font-medium text-ink">
              Sent for review
            </p>
          )}
          <Button type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
            Send for review
          </Button>
          </fieldset>
        </form>
      </Card>
      {mine.length > 0 && (
        <ul className="space-y-3">
          {mine.map((x) => (
            <Card as="li" key={x.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words font-medium text-ink">{x.role_name}</span>
                <Badge tone={BADGE[x.status].tone}>{BADGE[x.status].text}</Badge>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm text-ink">{x.body}</p>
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
