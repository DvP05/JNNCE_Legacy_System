"use client";

import { useEffect, useRef } from "react";
import { Button } from "./Button";

/**
 * Two-step inline delete: "Delete" → "Confirm delete" + "Cancel", in place, no
 * dialog. Controlled (`armed`) so a list can keep one row armed at a time.
 * Focus moves to "Confirm delete" when armed and back to "Delete" on cancel.
 * `subject` (e.g. the row's name) extends the accessible names: "Delete OS",
 * "Confirm delete OS", "Cancel deleting OS"; the visible words stay short.
 * `label` replaces the first button's words when the action needs its own
 * wording ("Not my mentee" arming a "Confirm remove").
 */
export function InlineConfirm({
  subject,
  verb = "Delete",
  verbing = "deleting",
  label,
  armed,
  disabled,
  onArm,
  onCancel,
  onConfirm,
}: {
  subject?: string;
  /** The action's word ("Reject"); the default is "Delete". `verbing` is its -ing form, for Cancel. */
  verb?: string;
  verbing?: string;
  label?: string;
  armed: boolean;
  disabled?: boolean;
  onArm: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const deleteRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const prev = useRef(armed);

  useEffect(() => {
    if (prev.current === armed) return;
    prev.current = armed;
    if (armed) confirmRef.current?.focus();
    else if (document.activeElement === document.body) deleteRef.current?.focus();
  }, [armed]);

  const name = (verb: string) => (subject ? `${verb} ${subject}` : undefined);

  if (!armed) {
    return (
      <Button
        ref={deleteRef}
        variant="secondary"
        disabled={disabled}
        onClick={onArm}
        aria-label={name(label ?? verb)}
      >
        {label ?? verb}
      </Button>
    );
  }
  return (
    <>
      <Button
        ref={confirmRef}
        variant="danger"
        disabled={disabled}
        onClick={onConfirm}
        aria-label={name(`Confirm ${verb.toLowerCase()}`)}
      >
        {`Confirm ${verb.toLowerCase()}`}
      </Button>
      <Button variant="ghost" onClick={onCancel} aria-label={name(`Cancel ${verbing}`)}>
        Cancel
      </Button>
    </>
  );
}
