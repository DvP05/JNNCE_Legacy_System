"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import { ConstellationList } from "@/components/ConstellationList";
import { SuppressedNotice } from "@/components/SuppressedNotice";
import { Button } from "@/components/ui/Button";
import type { ConstellationResult } from "@/lib/api";
import { GRAPH_HEIGHT, hiddenNote, KIND_BG, KIND_LABEL, KINDS } from "@/lib/constellation";
import { graphFallback, subscribeGraphFallback, type FallbackReason } from "@/lib/device";
import { useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The space the graph takes (search row + canvas), held while its chunk loads: no loader, no shift. */
function GraphSpace() {
  return (
    <div aria-hidden="true" className="space-y-4">
      <div className="h-[74px]" />
      <div className={cn("rounded-lg border border-rule bg-paper dark:bg-card", GRAPH_HEIGHT)} />
    </div>
  );
}

// sigma + graphology + forceatlas2 live in this async chunk only (WebGL; client-only).
const Constellation = dynamic(() => import("./Constellation").then((m) => m.Constellation), {
  ssr: false,
  loading: GraphSpace,
});

const WHY: Record<FallbackReason, string> = {
  "low-end": "Showing the list: it's lighter on this device.",
  "no-webgl": "Showing the list: this browser can't draw the graph.",
  "reduced-motion": "Showing the list because your device asks for reduced motion.",
};

type Mode = "graph" | "list";

/**
 * Picks graph or list: the list on low-end devices, without WebGL2, or under
 * prefers-reduced-motion; the user can switch either way. Before hydration the
 * device is unknown, so the graph's space is reserved and nothing is faked.
 */
export function ConstellationLoader({ data }: { data: ConstellationResult }) {
  // "none" = draw the graph; undefined = not known yet (server / first paint).
  const reason = useSyncExternalStore(
    subscribeGraphFallback,
    () => graphFallback() ?? "none",
    () => undefined,
  );
  const reduceMotion = useReducedMotion();
  const [choice, setChoice] = useState<Mode | null>(null);

  if (data.suppressed) return <SuppressedNotice cohortSize={null} kMin={5} />;

  const auto: Mode | null = reason === undefined ? null : reason === "none" ? "graph" : "list";
  const mode = choice ?? auto;
  const note = hiddenNote(data.hidden_edges);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <ul aria-label="Legend" className="flex flex-wrap gap-x-6 gap-y-2">
          {KINDS.map((k) => (
            <li
              key={k}
              className="flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted"
            >
              <span aria-hidden="true" className={cn("size-2.5 rounded-[5px]", KIND_BG[k])} />
              {KIND_LABEL[k]}
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={() => setChoice(mode === "list" ? "graph" : "list")}>
          {mode === "list" ? "View as graph" : "View as list"}
        </Button>
      </div>

      {mode === "list" && choice === null && reason && reason !== "none" && (
        <p className="text-sm text-ink-muted">{WHY[reason]}</p>
      )}

      {mode === null ? (
        <GraphSpace />
      ) : mode === "graph" ? (
        <Constellation data={data} reducedMotion={reduceMotion !== false} />
      ) : (
        <ConstellationList data={data} />
      )}

      {note && <p className="text-sm text-ink-muted">{note}</p>}
    </div>
  );
}
