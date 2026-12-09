import { Card } from "@/components/ui/Card";

export const PENDING_TITLE = "Almost there";
export const PENDING_BODY =
  "The department will confirm this is you, usually within a few days. Until then your record counts in totals but your name isn't shown.";
/** Why edit controls are off while a claim waits (shown beside them). */
export const PENDING_LOCKED = "Your claim is waiting for staff approval, so editing is paused.";

/** Claim waiting for staff: shown once, near the top of /me. */
export function ClaimPendingNotice() {
  return (
    <Card>
      <div role="status" className="space-y-2">
        <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          {PENDING_TITLE}
        </h2>
        <p className="max-w-[60ch] text-ink-muted">{PENDING_BODY}</p>
      </div>
    </Card>
  );
}
