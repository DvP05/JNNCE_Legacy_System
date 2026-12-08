"use client";

import { useEffect, useRef } from "react";
import { Button } from "./Button";

/**
 * Two-step inline delete: "Delete" → "Confirm delete" + "Cancel", in place, no
 * dialog. Controlled (`armed`) so a list can keep one row armed at a time.
 * Focus moves to "Confirm delete" when armed and back to "Delete" on cancel.
 * `subject` (e.g. the row's name) extends the accessible names: "Delete OS",
 * "Confirm delete OS", "Cancel deleting OS"; the visible words stay short.
 */
export function InlineConfirm({
  subject,
  armed,
  disabled,
  onArm,
  onCancel,
  onConfirm,
}: {
  subject?: string;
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
        aria-label={name("Delete")}
      >
        Delete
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
        aria-label={name("Confirm delete")}
      >
        Confirm delete
      </Button>
      <Button variant="ghost" onClick={onCancel} aria-label={name("Cancel deleting")}>
        Cancel
      </Button>
    </>
  );
}
