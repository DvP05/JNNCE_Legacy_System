import { FileLabel } from "@/components/ui/FileLabel";
import type { Twin } from "@/lib/api";

const label = "font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted";

function Steps({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="min-w-0">
      <h4 className={label}>{title}</h4>
      <ul className="mt-2 space-y-1.5 text-sm text-ink">
        {items.map((s, i) => (
          <li key={`${s}-${i}`} className="break-words border-l border-rule pl-3">
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A senior who looked like you: file row, label, match %, what you share, what came next. */
export function TwinCard({ twin }: { twin: Twin }) {
  return (
    <li
      data-testid="twin-card"
      className="min-w-0 space-y-5 rounded-lg border border-rule bg-card p-5 text-ink"
    >
      <div className="flex items-start justify-between gap-4 border-b border-rule pb-4">
        <div className="min-w-0 space-y-2">
          <FileLabel parts={[`Class of ${twin.batch_year}`]} />
          <h3 className="break-words font-display text-2xl font-bold leading-[0.95] tracking-[-0.02em]">
            {twin.label}
          </h3>
        </div>
        <p className="shrink-0 text-right">
          <span className="block font-display text-3xl font-extrabold leading-[0.95] tracking-[-0.02em] tabular-nums">
            {`${Math.round(twin.similarity * 100)}%`}
          </span>
          <span className={label}>match</span>
        </p>
      </div>
      {twin.shared.length > 0 && (
        <p className="break-words text-sm">
          <span className={`${label} mr-2`}>You share</span>
          {twin.shared.join(" · ")}
        </p>
      )}
      <Steps title="What they did next" items={twin.next_steps} />
      <Steps title="Outcomes" items={twin.outcomes} />
    </li>
  );
}
