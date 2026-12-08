import { Button } from "@/components/ui/Button";

/** Empty state for a role below K: display line, the k-rule sentence, one action. No counts. */
export function SuppressedNotice({
  cohortSize,
  kMin,
}: {
  cohortSize: number | null;
  kMin: number;
}) {
  const empty = cohortSize === 0;
  const text = empty
    ? "No seniors on this path yet."
    : `Fewer than ${kMin} seniors so far: we show patterns once at least ${kMin} seniors share this path.`;
  return (
    <div className="min-w-0 space-y-3 border-t border-rule py-10">
      <h2 className="font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink">
        {empty ? "This file is empty." : "Patterns held back."}
      </h2>
      <p className="max-w-[55ch] text-ink-muted">{text}</p>
      <Button href="/roles" variant="secondary">
        Browse other roles
      </Button>
    </div>
  );
}
