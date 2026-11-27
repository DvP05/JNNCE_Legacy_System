import type { Twin } from "@/lib/api";

function Bullets({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="text-sm font-medium">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
        {items.map((s, i) => (
          <li key={`${s}-${i}`} className="break-words">
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TwinCard({ twin }: { twin: Twin }) {
  return (
    <li
      data-testid="twin-card"
      className="min-w-0 space-y-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="break-words font-medium">{twin.label}</h3>
        <span className="text-sm font-medium">
          {`${Math.round(twin.similarity * 100)}% match`}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">{`Class of ${twin.batch_year}`}</p>
      {twin.shared.length > 0 && (
        <ul aria-label="Shared items" className="flex flex-wrap gap-2">
          {twin.shared.map((s, i) => (
            <li
              key={`${i}-${s}`}
              className="break-words rounded-full border px-2 py-0.5 text-xs"
            >
              {s}
            </li>
          ))}
        </ul>
      )}
      <Bullets title="What they did next" items={twin.next_steps} />
      <Bullets title="Outcomes" items={twin.outcomes} />
    </li>
  );
}
