import { ShareBar } from "@/components/ShareBar";
import { TwinCard } from "@/components/TwinCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { TwinsResult } from "@/lib/api";

const sectionTitle =
  "break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink";

export function TwinsResults({ result }: { result: TwinsResult }) {
  const dist =
    !result.suppressed && result.outcome_distribution && result.neighbourhood
      ? Object.entries(result.outcome_distribution).sort((a, b) => b[1] - a[1])
      : [];

  return (
    <section aria-label="Results" className="min-w-0 space-y-10">
      {result.unknown_items.length > 0 && (
        <p className="break-words text-sm text-ink-muted">
          {`Not in our records yet: ${result.unknown_items.join(", ")}`}
        </p>
      )}
      {result.suppressed ? (
        <div className="min-w-0 space-y-3 border-t border-rule pt-6">
          <h2 className={sectionTitle}>Outcomes held back.</h2>
          <p className="max-w-[55ch] text-ink-muted">
            Not enough similar seniors yet to show where people like you ended up.
          </p>
          <Button href="/roles" variant="secondary">
            Browse roles instead
          </Button>
        </div>
      ) : (
        dist.length > 0 && (
          <Card as="div" className="space-y-5">
            <h2 className={sectionTitle}>
              {`Where ${result.neighbourhood} similar seniors ended up`}
            </h2>
            <ul className="space-y-4">
              {dist.map(([name, count]) => (
                <li key={name} className="min-w-0">
                  <ShareBar
                    label={name}
                    people={count}
                    share={count / (result.neighbourhood as number)}
                  />
                </li>
              ))}
            </ul>
          </Card>
        )
      )}
      {result.twins.length > 0 && (
        <div className="min-w-0 space-y-5">
          <h2 className={sectionTitle}>Your twins</h2>
          <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {result.twins.map((t) => (
              <TwinCard key={t.person_id} twin={t} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
