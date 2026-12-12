import { Card } from "@/components/ui/Card";
import { FileLabel } from "@/components/ui/FileLabel";
import type { ReaderLetters } from "@/lib/api";

/**
 * "Letters from seniors": what the API says a reader may open, in its own words.
 * Bodies are plain text (line breaks kept), never HTML. Renders nothing when the
 * API sent no letters, no teaser and no note. Safe to render on the server.
 */
export function Letters({
  data,
  as: H = "h2",
  className,
}: {
  data: ReaderLetters;
  /** Heading level; "h3" inside another section. */
  as?: "h2" | "h3";
  className?: string;
}) {
  if (data.letters.length === 0 && !data.teaser && !data.note) return null;
  return (
    <section aria-labelledby="letters-h" className={className ?? "min-w-0 space-y-6"}>
      <H
        id="letters-h"
        className={
          H === "h2"
            ? "break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink sm:text-4xl"
            : "font-display text-2xl font-bold leading-[0.95] tracking-[-0.02em] text-ink"
        }
      >
        Letters from seniors
      </H>
      {data.note && <p className="max-w-[60ch] text-ink-muted">{data.note}</p>}
      {data.letters.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.letters.map((l) => (
            <Card as="li" key={l.id} label={<FileLabel parts={[`Opens in Sem ${l.open_semester}`]} />}>
              <p className="max-w-[65ch] whitespace-pre-line break-words text-ink">{l.body}</p>
              <p className="mt-3 break-words text-sm text-ink-muted">{l.byline}</p>
            </Card>
          ))}
        </ul>
      )}
      {data.teaser && <p className="max-w-[60ch] text-ink-muted">{data.teaser}</p>}
    </section>
  );
}
