"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import {
  ApiError,
  approveClaim,
  errorMessage,
  rejectClaim,
  type ClaimRequest,
} from "@/lib/api";

const HOW = { email: "Email", shared: "Shared link" } as const;

/** What the department can tell from the claim: did the account email and the USN line up? */
function checks(r: ClaimRequest): { text: string; ok: boolean }[] {
  const out = [{ text: r.email_matched ? "Email matches" : "Email differs", ok: r.email_matched }];
  if (r.usn_matched) out.push({ text: "USN matched", ok: true });
  return out;
}

export function StaffClaimRequests({ initial }: { initial: ClaimRequest[] }) {
  const router = useRouter();
  const [decided, setDecided] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: number, fn: (id: number) => Promise<void>) {
    setBusyId(id);
    setArmed(null);
    setError(null);
    try {
      await fn(id);
      setDecided((d) => [...d, id]);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Someone else decided it first: it is no longer waiting.
        setDecided((d) => [...d, id]);
      }
      setError(errorMessage(e, "That didn't work — try again."));
    } finally {
      setBusyId(null);
    }
  }

  const rows = initial.filter((r) => !decided.includes(r.id));
  return (
    <div className="space-y-4">
      <FormError>{error}</FormError>
      {rows.length === 0 ? (
        <p className="text-ink-muted">No claims waiting for approval.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <Card
              as="li"
              key={r.id}
              label={<FileLabel parts={[`Claim ${r.id}`, HOW[r.send_mode]]} />}
            >
              <p className="break-words font-display text-xl font-bold tracking-[-0.02em] text-ink">
                {r.display_name}
              </p>
              <p className="mt-1 break-words text-sm text-ink-muted">
                {`Batch of ${r.batch_year} · claimed by `}
                <span className="break-all">{r.claimant_email}</span>
              </p>
              <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <dt className="text-ink-muted">Invited by</dt>
                <dd className="font-medium text-ink">{HOW[r.send_mode]}</dd>
                <dt className="sr-only">Checks</dt>
                <dd className="flex flex-wrap gap-2">
                  {checks(r).map((c) => (
                    <Badge key={c.text} tone={c.ok ? "success" : "warning"}>
                      {c.text}
                    </Badge>
                  ))}
                </dd>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  className="w-full sm:w-auto"
                  disabled={busyId === r.id}
                  onClick={() => act(r.id, approveClaim)}
                  aria-label={`Approve ${r.display_name}`}
                >
                  Approve
                </Button>
                <InlineConfirm
                  subject={r.display_name}
                  verb="Reject"
                  verbing="rejecting"
                  armed={armed === r.id}
                  disabled={busyId === r.id}
                  onArm={() => setArmed(r.id)}
                  onCancel={() => setArmed(null)}
                  onConfirm={() => act(r.id, rejectClaim)}
                />
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
