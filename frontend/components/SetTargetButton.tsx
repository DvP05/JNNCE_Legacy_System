"use client";

import Link from "next/link";
import { useState } from "react";
import { PENDING_LOCKED } from "@/components/ClaimPendingNotice";
import { Button } from "@/components/ui/Button";
import { CheckMark } from "@/components/ui/CheckMark";
import { FormError } from "@/components/ui/FormError";
import { errorMessage, setTarget } from "@/lib/api";

const myPath =
  "inline-flex min-h-11 items-center rounded-md text-sm font-medium text-ink underline underline-offset-4 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** "Set as my target" on a role page, for signed-in students. */
export function SetTargetButton({
  roleKey,
  isTarget: initial = false,
  pending = false,
}: {
  roleKey: string;
  isTarget?: boolean;
  pending?: boolean;
}) {
  const [isTarget, setIsTarget] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setBusy(true);
    setError(null);
    try {
      await setTarget(roleKey);
      setIsTarget(true);
    } catch (e) {
      setError(errorMessage(e, "Couldn't set your target — try again."));
    } finally {
      setBusy(false);
    }
  }

  if (isTarget) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1" role="status">
        <span className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
          <CheckMark className="size-4 shrink-0 text-chart-3" />
          Your target role
        </span>
        <Link href="/me#path" className={myPath}>
          See my path
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Button disabled={pending || busy} onClick={onClick} aria-describedby={pending ? "target-locked" : undefined}>
        Set as my target
      </Button>
      {pending && (
        <p id="target-locked" className="max-w-[40ch] text-sm text-ink-muted">
          {PENDING_LOCKED}
        </p>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
