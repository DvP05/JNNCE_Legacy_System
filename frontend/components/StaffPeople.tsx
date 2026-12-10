"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import {
  errorMessage,
  listStaffPeople,
  unverifyPerson,
  verifyPerson,
  type StaffPerson,
  type StaffState,
} from "@/lib/api";
import { branchLabel } from "@/lib/branches";

function fmt(iso: string): string {
  return iso.slice(0, 10);
}

const dt = "font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted";

export function StaffPeople({ initial }: { initial: StaffPerson[] }) {
  const router = useRouter();
  const [state, setState] = useState<StaffState>("pending");
  const [rows, setRows] = useState(initial);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(next: StaffState) {
    setError(null);
    try {
      setRows(await listStaffPeople(next));
    } catch (e) {
      setError(errorMessage(e, "Couldn't load profiles — try again."));
    }
  }

  async function onFilter(next: StaffState) {
    setState(next);
    await load(next);
  }

  async function act(id: number, fn: (id: number) => Promise<unknown>) {
    setBusyId(id);
    setError(null);
    try {
      await fn(id);
      await load(state);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e, "That didn't work — try again."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Field
        as="select"
        id="staff-state"
        label="Show"
        value={state}
        onChange={(e) => onFilter(e.target.value as StaffState)}
        className="sm:max-w-48"
      >
        <option value="pending">Pending</option>
        <option value="verified">Verified</option>
        <option value="all">All</option>
      </Field>
      <FormError>{error}</FormError>
      {rows.length === 0 ? (
        <p className="text-ink-muted">No profiles here.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((p) => (
            <Card as="li" key={p.person_id} className="flex flex-col">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="min-w-0 break-words font-display text-xl font-bold tracking-[-0.02em] text-ink">
                  {p.display_name}
                </span>
                <span className="font-mono text-xs font-medium tracking-[0.06em] text-ink-muted">{`#${p.person_id}`}</span>
              </div>
              <div className="mt-2">
                <Badge tone={p.counted ? "success" : "neutral"}>
                  {p.counted ? `Counted · ${p.via ?? "—"}` : "Not counted"}
                </Badge>
              </div>
              <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 text-sm text-ink">
                <dt className={dt}>Batch</dt>
                <dd>{p.batch_year}</dd>
                <dt className={dt}>Branch</dt>
                <dd>{branchLabel(p.branch_code)}</dd>
                <dt className={dt}>Origin</dt>
                <dd>{p.origin}</dd>
                <dt className={dt}>Email</dt>
                <dd className="break-all">{p.email ?? "—"}</dd>
                <dt className={dt}>Created</dt>
                <dd>{fmt(p.created_at)}</dd>
              </dl>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                {p.via === "staff" ? (
                  <Button
                    variant="secondary"
                    className="w-full sm:w-auto"
                    disabled={busyId === p.person_id}
                    onClick={() => act(p.person_id, unverifyPerson)}
                  >
                    Unverify
                  </Button>
                ) : (
                  <Button
                    className="w-full sm:w-auto"
                    disabled={busyId === p.person_id}
                    onClick={() => act(p.person_id, verifyPerson)}
                  >
                    Verify
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
