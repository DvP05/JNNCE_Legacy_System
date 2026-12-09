"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { stackTable as t } from "@/components/ui/stackTable";
import { cn } from "@/lib/utils";
import {
  ApiError,
  eraseImportedPerson,
  errorMessage,
  exportLinksUrl,
  listInvites,
  sendInvites,
  sharedLink,
  type InviteRow,
  type InviteState,
  type SendResult,
} from "@/lib/api";

const STATES: { value: InviteState; label: string; tone: BadgeTone }[] = [
  { value: "not_invited", label: "not invited", tone: "neutral" },
  { value: "queued", label: "queued", tone: "neutral" },
  { value: "invited", label: "invited", tone: "neutral" },
  { value: "failed", label: "failed", tone: "danger" },
  { value: "pending", label: "awaiting approval", tone: "warning" },
  { value: "claimed", label: "claimed", tone: "success" },
];
const STATE = Object.fromEntries(STATES.map((s) => [s.value, s])) as Record<
  InviteState,
  (typeof STATES)[number]
>;

/** Can get an email invite at all (re-sending to "invited" is allowed). */
function selectable(r: InviteRow): boolean {
  return r.has_email && (r.state === "not_invited" || r.state === "failed" || r.state === "invited");
}
/** What "Select all eligible" picks: never emailed, or the last attempt failed. */
function eligible(r: InviteRow): boolean {
  return r.has_email && (r.state === "not_invited" || r.state === "failed");
}
/** A shared link makes sense until the record is claimed or a claim is waiting. */
function linkable(r: InviteRow): boolean {
  return r.state !== "claimed" && r.state !== "pending";
}

function sentMessage(r: SendResult): string {
  const parts = [`${r.queued} queued — emails go out over the next few minutes`];
  if (r.skipped_no_email) parts.push(`${r.skipped_no_email} had no email`);
  if (r.skipped_claimed) parts.push(`${r.skipped_claimed} already claimed`);
  return `${parts.join(" · ")}.`;
}

const checkbox =
  "size-5 shrink-0 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-40";

const WAITING_HINT = " Reject the claim first, in section 06, then erase.";

export function StaffInvites({ initial }: { initial: InviteRow[] }) {
  const router = useRouter();
  const [erasing, setErasing] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [eraseError, setEraseError] = useState<string | null>(null);
  const [rows, setRows] = useState(initial);
  const [batch, setBatch] = useState<number | null>(null);
  const [state, setState] = useState<InviteState | null>(null);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [busy, setBusy] = useState<number | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [manual, setManual] = useState<{ name: string; url: string } | null>(null);
  const [years, setYears] = useState<number[]>(() =>
    [...new Set(initial.map((r) => r.batch_year))].sort((a, b) => b - a),
  );

  // A server refresh (after an import) brings a new list: show it, keep the filters.
  useEffect(() => {
    setYears((ys) => [...new Set([...ys, ...initial.map((r) => r.batch_year)])].sort((a, b) => b - a));
    if (batch === null && state === null) setRows(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const eligibleIds = useMemo(() => rows.filter(eligible).map((r) => r.person_id), [rows]);
  const allEligible = eligibleIds.length > 0 && eligibleIds.every((id) => selected.has(id));
  const chosen = rows.filter((r) => selected.has(r.person_id) && selectable(r)).map((r) => r.person_id);

  // Only the newest list request may update the table (filters can change faster than replies).
  const loadSeq = useRef(0);

  /** Reloads the list; false if it failed. `quiet` leaves the error to the caller. */
  async function load(
    nextBatch: number | null,
    nextState: InviteState | null,
    { quiet = false }: { quiet?: boolean } = {},
  ): Promise<boolean> {
    const seq = ++loadSeq.current;
    if (!quiet) setError(null);
    try {
      const next = await listInvites({ batch_year: nextBatch, state: nextState });
      if (seq !== loadSeq.current) return true;
      setRows(next);
      setSelected((s) => new Set(next.filter((r) => s.has(r.person_id) && selectable(r)).map((r) => r.person_id)));
      return true;
    } catch (e) {
      if (seq !== loadSeq.current) return true;
      if (!quiet) setError(errorMessage(e, "Couldn't load invites — try again."));
      return false;
    }
  }

  function toggle(id: number) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function toggleAll() {
    setSelected((s) => {
      const n = new Set(s);
      for (const id of eligibleIds) {
        if (allEligible) n.delete(id);
        else n.add(id);
      }
      return n;
    });
  }

  async function send(ids: number[], who: number | "send") {
    if (ids.length === 0) return;
    setBusy(who);
    setError(null);
    setStatus(null);
    let r: SendResult;
    try {
      r = await sendInvites(ids);
    } catch (e) {
      setError(errorMessage(e, "Couldn't queue the invites — try again."));
      setBusy(null);
      return;
    }
    setStatus(sentMessage(r));
    setSelected((s) => {
      const n = new Set(s);
      for (const id of ids) n.delete(id);
      return n;
    });
    // The send worked; a failed reload only means the table is out of date.
    if (!(await load(batch, state, { quiet: true }))) {
      setStatus(`${sentMessage(r)} Refresh to see the latest states.`);
    }
    setBusy(null);
  }

  async function copyLink(r: InviteRow) {
    setBusy(r.person_id);
    setError(null);
    setStatus(null);
    setManual(null);
    let url: string;
    try {
      url = (await sharedLink(r.person_id)).url;
    } catch (e) {
      setError(errorMessage(e, "Couldn't make a link — try again."));
      setBusy(null);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus(`Copied ${r.display_name}'s link. It works once and expires in 14 days.`);
    } catch {
      // Clipboard refused (permissions, http): show it to copy by hand.
      setManual({ name: r.display_name, url });
    } finally {
      setBusy(null);
    }
  }

  async function erase(r: InviteRow) {
    if (typed !== r.display_name) return;
    setBusy(r.person_id);
    setEraseError(null);
    setError(null);
    setStatus(null);
    try {
      await eraseImportedPerson(r.person_id, typed);
    } catch (e) {
      let msg = errorMessage(e, "Couldn't erase this record — try again.");
      if (e instanceof ApiError && e.status === 409 && r.state === "pending") msg += WAITING_HINT;
      setEraseError(msg);
      setBusy(null);
      return;
    }
    setRows((rs) => rs.filter((x) => x.person_id !== r.person_id));
    setSelected((s) => {
      const n = new Set(s);
      n.delete(r.person_id);
      return n;
    });
    setErasing(null);
    setTyped("");
    setStatus(`Erased ${r.display_name}. A re-import will skip them.`);
    setBusy(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
        <Field
          as="select"
          id="invite-batch"
          label="Batch"
          value={batch ?? ""}
          onChange={(e) => {
            const v = e.target.value ? Number(e.target.value) : null;
            setBatch(v);
            setManual(null);
            void load(v, state);
          }}
          className="sm:w-40"
        >
          <option value="">All batches</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Field>
        <Field
          as="select"
          id="invite-state"
          label="State"
          value={state ?? ""}
          onChange={(e) => {
            const v = (e.target.value || null) as InviteState | null;
            setState(v);
            setManual(null);
            void load(batch, v);
          }}
          className="sm:w-52"
        >
          <option value="">All states</option>
          {STATES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Field>
      </div>

      <div className="space-y-3 rounded-lg border border-rule bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink sm:mr-auto">
            <input
              type="checkbox"
              className={checkbox}
              checked={allEligible}
              disabled={eligibleIds.length === 0}
              onChange={toggleAll}
            />
            Select all eligible
          </label>
          <Button
            disabled={chosen.length === 0 || busy !== null}
            onClick={() => send(chosen, "send")}
            className="w-full sm:w-auto"
          >
            {`Send email invites (${chosen.length})`}
          </Button>
          <a
            href={exportLinksUrl(batch)}
            download
            className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}
          >
            Download links (CSV)
          </a>
        </div>
        <p className="text-sm text-ink-muted">
          Eligible: has an email and was never invited, or the last attempt failed. For
          WhatsApp groups, copy or download shared links. Shared links ask for the USN and need
          your approval.
        </p>
      </div>

      <FormError>{error}</FormError>
      {status && (
        <p role="status" className="text-sm font-medium text-ink">
          {status}
        </p>
      )}
      {manual && (
        <Field
          id="invite-manual-link"
          label={`Shared link for ${manual.name}`}
          readOnly
          value={manual.url}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          hint="Copying was blocked — select the link and copy it yourself. It works once and expires in 14 days."
          className="max-w-2xl"
        />
      )}

      {rows.length === 0 ? (
        <p className="text-ink-muted">
          {batch === null && state === null
            ? "No imported people yet. Import a spreadsheet above, then invite them here."
            : "Nobody matches these filters."}
        </p>
      ) : (
        <table aria-label="Invites" className={t.table}>
          <thead className={t.thead}>
            <tr className="border-b border-rule">
              <th scope="col" className={t.th}>
                <span className="sr-only">Select</span>
              </th>
              <th scope="col" className={t.th}>Name</th>
              <th scope="col" className={t.th}>Batch</th>
              <th scope="col" className={t.th}>State</th>
              <th scope="col" className={t.th}>Invited</th>
              <th scope="col" className={t.th}>Email</th>
              <th scope="col" className={t.th}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className={t.tbody}>
            {rows.map((r) => {
              const s = STATE[r.state];
              return (
                <tr
                  key={r.person_id}
                  className="border-b border-rule max-sm:grid max-sm:grid-cols-[2.75rem_minmax(0,1fr)] max-sm:py-3"
                >
                  <td className="w-11 py-1 pr-0 align-middle max-sm:row-span-6 max-sm:p-0 max-sm:pt-0">
                    <label className="-ml-3 inline-flex size-11 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        className={checkbox}
                        aria-label={`Select ${r.display_name}`}
                        checked={selected.has(r.person_id)}
                        disabled={!selectable(r)}
                        onChange={() => toggle(r.person_id)}
                      />
                    </label>
                  </td>
                  <td
                    className={cn(
                      t.cell,
                      "break-words font-medium sm:py-3.5 max-sm:col-start-2 max-sm:min-h-11 max-sm:items-center max-sm:font-display max-sm:text-lg max-sm:font-bold",
                    )}
                  >
                    {r.display_name}
                  </td>
                  <td data-label="Batch" className={cn(t.td, "tabular-nums sm:py-3.5 max-sm:col-start-2")}>
                    {r.batch_year}
                  </td>
                  <td data-label="State" className={cn(t.td, "sm:py-3 max-sm:col-start-2")}>
                    <div className="min-w-0 space-y-1">
                      <Badge tone={s.tone}>{s.label}</Badge>
                      {r.state === "failed" && r.last_error && (
                        <p className="max-w-[32ch] break-words text-xs text-danger-ink">
                          {r.last_error}
                        </p>
                      )}
                    </div>
                  </td>
                  <td data-label="Invited" className={cn(t.td, "tabular-nums sm:py-3.5 max-sm:col-start-2")}>
                    {r.invited_at ? r.invited_at.slice(0, 10) : "—"}
                  </td>
                  <td data-label="Email" className={cn(t.td, "sm:py-3.5 max-sm:col-start-2")}>
                    {r.has_email ? "Yes" : "No"}
                  </td>
                  <td className={cn(t.cell, "max-sm:col-start-2 max-sm:pt-2")}>
                    <div className="flex flex-wrap justify-end gap-2 max-sm:w-full max-sm:justify-start">
                      {r.state === "failed" && r.has_email && (
                        <Button
                          variant="secondary"
                          disabled={busy !== null}
                          onClick={() => send([r.person_id], r.person_id)}
                          aria-label={`Retry invite for ${r.display_name}`}
                        >
                          Retry
                        </Button>
                      )}
                      {linkable(r) && (
                        <Button
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => copyLink(r)}
                          aria-label={`Copy link for ${r.display_name}`}
                        >
                          Copy link
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        disabled={busy !== null}
                        onClick={() => {
                          setErasing(r.person_id);
                          setTyped("");
                          setEraseError(null);
                        }}
                        aria-label={`Erase ${r.display_name}`}
                      >
                        Erase
                      </Button>
                    </div>
                    {erasing === r.person_id && (
                      <div className="mt-3 w-full space-y-3 sm:max-w-xs sm:ml-auto">
                        <p className="text-sm text-ink">
                          Deletes this person, their timeline and contact details for good.
                        </p>
                        <Field
                          id={`erase-name-${r.person_id}`}
                          label={`Type ${r.display_name} to confirm`}
                          autoComplete="off"
                          autoFocus
                          value={typed}
                          onChange={(e) => setTyped(e.target.value)}
                        />
                        {eraseError && (
                          <p id={`erase-err-${r.person_id}`} className="text-sm text-danger-ink">
                            {eraseError}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="danger"
                            disabled={typed !== r.display_name || busy !== null}
                            onClick={() => erase(r)}
                            aria-label={`Erase ${r.display_name} for good`}
                          >
                            Erase for good
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => setErasing(null)}
                            aria-label={`Cancel erasing ${r.display_name}`}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
