import { ShareBar } from "@/components/ShareBar";
import { TwinCard } from "@/components/TwinCard";
import type { TwinsResult } from "@/lib/api";

export function TwinsResults({ result }: { result: TwinsResult }) {
  const dist =
    !result.suppressed && result.outcome_distribution && result.neighbourhood
      ? Object.entries(result.outcome_distribution).sort((a, b) => b[1] - a[1])
      : [];

  return (
    <section className="space-y-6">
      {result.unknown_items.length > 0 && (
        <p className="break-words text-sm text-muted-foreground">
          {`Not in our records yet: ${result.unknown_items.join(", ")}`}
        </p>
      )}
      {result.suppressed ? (
        <p className="rounded-lg border bg-muted/50 p-4 text-sm text-muted-foreground">
          Not enough similar seniors yet to show where people like you ended up.
        </p>
      ) : (
        dist.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold">
              {`Where ${result.neighbourhood} similar seniors ended up`}
            </h2>
            <ul className="mt-2 space-y-3">
              {dist.map(([name, count]) => (
                <li key={name} className="min-w-0">
                  <div className="break-words text-sm font-medium">{name}</div>
                  <ShareBar
                    people={count}
                    share={count / (result.neighbourhood as number)}
                  />
                </li>
              ))}
            </ul>
          </div>
        )
      )}
      {result.twins.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold">Your twins</h2>
          <ul className="mt-2 grid grid-cols-1 gap-3">
            {result.twins.map((t) => (
              <TwinCard key={t.person_id} twin={t} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
