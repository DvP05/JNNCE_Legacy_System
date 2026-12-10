"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CHECK, CHECK_ROW } from "@/components/ConsentFields";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { ApiError, errorMessage, setShare, type ShareState } from "@/lib/api";

export const SHARE_LABEL = "Share with my proctor";
export const SHARE_EXPLAINER =
  "Your proctor sees your target, gaps, roadmap and notes. You can turn this off any time.";
const NEED_USN = "Enter your USN to share with your proctor.";

/**
 * The proctor-sharing switch. The USN is asked for only when the department
 * doesn't already have it, and it is never shown back once sent. A USN the student
 * typed themselves can be replaced ("Change USN") while sharing is on; turning sharing
 * off deletes a typed USN, and a department USN cannot be changed here.
 */
export function ShareWithProctor({
  initial,
  pending = false,
}: {
  initial: ShareState;
  pending?: boolean;
}) {
  const [state, setState] = useState(initial);
  const [asking, setAsking] = useState(false);
  const [changing, setChanging] = useState(false);
  const [usn, setUsn] = useState("");
  const [usnError, setUsnError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const usnRef = useRef<HTMLDivElement>(null);

  const usnOpen = asking || changing;

  useEffect(() => {
    if (usnOpen) usnRef.current?.querySelector("input")?.focus();
  }, [usnOpen]);

  function closeUsn() {
    setAsking(false);
    setChanging(false);
    setUsn("");
    setUsnError(null);
  }

  async function send(sharing: boolean, typed?: string) {
    setBusy(true);
    setError(null);
    setUsnError(null);
    try {
      const next = typed ? await setShare(sharing, typed) : await setShare(sharing);
      setState(next);
      closeUsn();
    } catch (e) {
      const msg = errorMessage(e, "Couldn't change sharing — try again.");
      if (typed && e instanceof ApiError && (e.status === 409 || e.status === 422)) setUsnError(msg);
      else setError(msg);
    } finally {
      setBusy(false);
    }
  }

  function onToggle(next: boolean) {
    setError(null);
    setUsnError(null);
    if (!next && asking) {
      closeUsn();
      return;
    }
    if (changing) closeUsn();
    if (next && !state.usn_known) {
      setAsking(true);
      return;
    }
    send(next);
  }

  function onSubmitUsn(e: FormEvent) {
    e.preventDefault();
    const typed = usn.trim();
    if (!typed) {
      setUsnError(NEED_USN);
      return;
    }
    send(true, typed);
  }

  const status = state.proctor_name ? `Your proctor: ${state.proctor_name}` : state.notice;
  const submitLabel = changing ? "Save USN" : "Share";

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label className={CHECK_ROW}>
          <input
            type="checkbox"
            role="switch"
            checked={state.sharing || asking}
            disabled={busy || pending}
            aria-describedby="share-what"
            onChange={(e) => onToggle(e.target.checked)}
            className={CHECK}
          />
          <span className="font-medium">{SHARE_LABEL}</span>
        </label>
        <p id="share-what" className="max-w-[60ch] pl-8 text-sm text-ink-muted">
          {SHARE_EXPLAINER}
        </p>
      </div>

      {status && !usnOpen && (
        <p className="border-t border-rule pt-4 text-ink" data-testid="share-status">
          {status}
        </p>
      )}

      {state.sharing && state.usn_source === "you" && !usnOpen && (
        <Button
          variant="ghost"
          disabled={busy || pending}
          onClick={() => {
            setError(null);
            setChanging(true);
          }}
          className="w-full sm:w-auto"
        >
          Change USN
        </Button>
      )}

      {usnOpen && (
        <form
          onSubmit={onSubmitUsn}
          noValidate
          className="space-y-3 border-t border-rule pt-4"
        >
          <div ref={usnRef} className="max-w-sm">
            <Field
              id="share-usn"
              label="Your USN"
              hint="As on your VTU marks card, e.g. 4JN22CD001"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
              value={usn}
              error={usnError}
              onChange={(e) => {
                setUsn(e.target.value);
                if (usnError) setUsnError(null);
              }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || pending} className="w-full sm:w-auto">
              {submitLabel}
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => (changing ? closeUsn() : onToggle(false))}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      <FormError>{error}</FormError>
    </div>
  );
}
