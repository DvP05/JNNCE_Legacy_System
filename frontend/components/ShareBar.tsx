export function ShareBar({ people, share }: { people: number; share: number }) {
  const pct = Math.round(share * 100);
  return (
    <div className="min-w-0">
      <span className="text-sm text-muted-foreground">
        {`${people} ${people === 1 ? "person" : "people"} · ${pct}%`}
      </span>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          data-testid="share-bar-fill"
          className="h-full rounded-full bg-primary"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
