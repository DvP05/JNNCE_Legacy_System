export function SuppressedNotice({
  cohortSize,
  kMin,
}: {
  cohortSize: number | null;
  kMin: number;
}) {
  const text =
    cohortSize === 0
      ? "No seniors on this path yet."
      : `Fewer than ${kMin} seniors so far: we show patterns once at least ${kMin} seniors share this path.`;
  return (
    <p className="rounded-lg border bg-muted/50 p-4 text-sm text-muted-foreground">
      {text}
    </p>
  );
}
