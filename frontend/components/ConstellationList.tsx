import Link from "next/link";
import type { ConstellationResult } from "@/lib/api";
import { connectionsOf, groupByKind, KIND_BG, KIND_PLURAL } from "@/lib/constellation";
import { cn } from "@/lib/utils";

const SHOWN = 5;

/**
 * The Constellation as text: one section per kind, each node with its people
 * and the nodes its seniors most often also had. The fallback on low-end / no
 * WebGL / reduced-motion devices, and always available via "View as list".
 */
export function ConstellationList({ data }: { data: ConstellationResult }) {
  return (
    <div className="min-w-0 space-y-12" data-testid="constellation-list">
      {groupByKind(data.nodes).map(([kind, nodes]) => {
        const headingId = `constellation-${kind}`;
        return (
          <section key={kind} aria-labelledby={headingId} className="min-w-0 space-y-4">
            <h2
              id={headingId}
              className="flex items-center gap-3 font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink"
            >
              <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-[2px]", KIND_BG[kind])} />
              {KIND_PLURAL[kind]}
            </h2>
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {nodes.map((n) => {
                const conns = connectionsOf(data, n.id).slice(0, SHOWN);
                return (
                  <li
                    key={n.id}
                    data-testid={`constellation-item-${n.id}`}
                    className="min-w-0 rounded-lg border border-rule bg-card p-4"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="min-w-0 break-words font-medium text-ink">{n.name}</h3>
                      <p className="shrink-0 font-mono text-xs font-medium text-ink-muted">{`${n.people} seniors`}</p>
                    </div>
                    {conns.length > 0 && (
                      <div className="mt-3 border-t border-rule pt-3">
                        <p className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
                          Seniors here also had
                        </p>
                        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink">
                          {conns.map(({ node: c, people }) => (
                            <li key={c.id} className="min-w-0 break-words">
                              {c.name}
                              <span className="ml-1.5 font-mono text-xs text-ink-muted">{people}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {n.href && (
                      <Link
                        href={n.href}
                        className={cn(
                          "-ml-1 mt-2 inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-ink underline underline-offset-4",
                          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        )}
                      >
                        Open role<span className="sr-only">{`: ${n.name}`}</span>
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
