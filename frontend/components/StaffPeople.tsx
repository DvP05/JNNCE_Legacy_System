"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  errorMessage,
  listStaffPeople,
  unverifyPerson,
  verifyPerson,
  type StaffPerson,
  type StaffState,
} from "@/lib/api";

const BTN =
  "inline-flex min-h-11 items-center justify-center rounded-md border px-4 py-2 disabled:opacity-60";

function fmt(iso: string): string {
  return iso.slice(0, 10);
}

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
    <div className="space-y-3">
      <div>
        <label htmlFor="staff-state" className="block text-sm font-medium">
          Show
        </label>
        <select
          id="staff-state"
          value={state}
          onChange={(e) => onFilter(e.target.value as StaffState)}
          className="mt-1 min-h-11 w-full rounded-md border px-3 py-2 sm:w-48"
        >
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="all">All</option>
        </select>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-muted-foreground">No profiles here.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((p) => (
            <li key={p.person_id} className="min-w-0 rounded-lg border p-3">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="break-words font-medium">{p.display_name}</span>
                <span className="text-sm text-muted-foreground">{`#${p.person_id}`}</span>
              </div>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Batch</dt>
                <dd>{p.batch_year}</dd>
                <dt className="text-muted-foreground">Branch</dt>
                <dd>{p.branch_code}</dd>
                <dt className="text-muted-foreground">Origin</dt>
                <dd>{p.origin}</dd>
                <dt className="text-muted-foreground">Email</dt>
                <dd className="break-all">{p.email ?? "—"}</dd>
                <dt className="text-muted-foreground">Counted</dt>
                <dd>{p.counted ? `Yes (${p.via ?? "—"})` : "No"}</dd>
                <dt className="text-muted-foreground">Created</dt>
                <dd>{fmt(p.created_at)}</dd>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                {p.via === "staff" ? (
                  <button
                    type="button"
                    className={`${BTN} w-full sm:w-auto`}
                    disabled={busyId === p.person_id}
                    onClick={() => act(p.person_id, unverifyPerson)}
                  >
                    Unverify
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`${BTN} w-full sm:w-auto`}
                    disabled={busyId === p.person_id}
                    onClick={() => act(p.person_id, verifyPerson)}
                  >
                    Verify
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
