"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import { errorMessage, publishLetter, rejectLetter, type StaffLetter } from "@/lib/api";

/** Staff section 08: pending time-capsule letters, to publish or reject. */
export function StaffLetters({ initial }: { initial: StaffLetter[] }) {
  const router = useRouter();
  const [decided, setDecided] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: number, fn: (id: number) => Promise<void>) {
    setArmed(null);
    setBusyId(id);
    setError(null);
    try {
      await fn(id);
      setDecided((d) => [...d, id]);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e, "That didn't work — try again."));
    } finally {
      setBusyId(null);
    }
  }

  const rows = initial.filter((x) => !decided.includes(x.id));
  return (
    <div className="space-y-4">
      <FormError>{error}</FormError>
      {rows.length === 0 ? (
        <p className="text-ink-muted">Nothing waiting for review.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((x) => (
            <Card
              as="li"
              key={x.id}
              label={<FileLabel parts={[`Letter ${x.id}`, `Opens in Sem ${x.open_semester}`, "Pending review"]} />}
            >
              <p className="break-words font-display text-xl font-bold tracking-[-0.02em] text-ink">
                {x.role_name}
              </p>
              <p className="mt-1 break-words text-sm text-ink-muted">
                {`${x.author_display_name}, batch ${x.author_batch_year} · `}
                <span className="break-all">{x.email ?? "—"}</span>
              </p>
              <p className="mt-3 max-w-[65ch] whitespace-pre-line break-words text-ink">{x.body}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  className="w-full sm:w-auto"
                  disabled={busyId === x.id}
                  onClick={() => act(x.id, publishLetter)}
                >
                  Publish
                </Button>
                <InlineConfirm
                  subject={x.role_name}
                  verb="Reject"
                  verbing="rejecting"
                  armed={armed === x.id}
                  disabled={busyId === x.id}
                  onArm={() => setArmed(x.id)}
                  onCancel={() => setArmed(null)}
                  onConfirm={() => act(x.id, rejectLetter)}
                />
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
