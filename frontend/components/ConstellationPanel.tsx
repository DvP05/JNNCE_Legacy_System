"use client";

import { useId, type Ref } from "react";
import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import type { ConstellationNode } from "@/lib/api";
import { KIND_BG, KIND_LABEL, type Connection } from "@/lib/constellation";
import { cn } from "@/lib/utils";

const SHOWN = 8;

/**
 * The selected node: name, kind, people, and the nodes its seniors most often
 * also had (each a button that focuses that node). Roles get "Open role".
 * `dialog`: the phone bottom sheet (a non-modal dialog named after the node);
 * otherwise a region beside the graph. The heading takes focus when it opens.
 */
export function ConstellationPanel({
  node,
  connections,
  onSelect,
  onClose,
  headingRef,
  dialog = false,
  className,
}: {
  node: ConstellationNode;
  connections: Connection[];
  onSelect: (id: string) => void;
  onClose: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  dialog?: boolean;
  className?: string;
}) {
  const headingId = useId();
  return (
    <section
      role={dialog ? "dialog" : undefined}
      aria-labelledby={headingId}
      data-testid="constellation-panel"
      className={cn("min-w-0", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <Eyebrow className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-[2px]", KIND_BG[node.kind])} />
            <span>{KIND_LABEL[node.kind]}</span>
          </Eyebrow>
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="break-words rounded-sm font-display focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring text-2xl font-bold leading-[0.95] tracking-[-0.02em] text-ink"
          >
            {node.name}
          </h2>
          <p className="text-sm text-ink-muted">{`${node.people} seniors`}</p>
        </div>
        <Button variant="ghost" onClick={onClose} className="-mr-2 shrink-0">
          Close
        </Button>
      </div>

      {connections.length > 0 && (
        <div className="mt-5 space-y-2">
          <p className="text-sm font-medium text-ink">Seniors here also had:</p>
          <ol className="divide-y divide-rule border-y border-rule">
            {connections.slice(0, SHOWN).map(({ node: c, people }) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-3 px-1 text-left text-sm text-ink",
                    "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  )}
                >
                  <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-[2px]", KIND_BG[c.kind])} />
                  <span className="min-w-0 flex-1 break-words">{c.name}</span>
                  <span className="shrink-0 font-mono text-xs text-ink-muted">{`${people} seniors`}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {node.href && (
        <Button href={node.href} variant="primary" className="mt-5">
          Open role
        </Button>
      )}
    </section>
  );
}
