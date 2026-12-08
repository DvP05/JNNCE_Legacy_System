import type { ExplainerOut } from "@/lib/api";

/** Seniors' notes as pull-quotes: Inter 500 with a 2px Path-orange rule. No quote-mark graphics. */
export function ExplainerList({
  roleName,
  items,
}: {
  roleName: string;
  items: ExplainerOut[];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="explainers-h" className="min-w-0 space-y-8">
      <h2
        id="explainers-h"
        className="break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink sm:text-4xl"
      >
        {`A day as a ${roleName}`}
      </h2>
      <ul className="grid gap-8 lg:grid-cols-2">
        {items.map((x) => (
          <li key={x.id} className="min-w-0">
            <figure className="border-l-2 border-path pl-5">
              <blockquote>
                <p className="max-w-[68ch] whitespace-pre-wrap break-words text-lg font-medium leading-relaxed text-ink">
                  {x.body}
                </p>
              </blockquote>
              <figcaption className="mt-3">
                <p className="break-words font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
                  {`— ${x.author_label}`}
                </p>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
