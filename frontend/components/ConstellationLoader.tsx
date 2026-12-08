"use client";

import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ConstellationList } from "@/components/ConstellationList";
import { SuppressedNotice } from "@/components/SuppressedNotice";
import { Button } from "@/components/ui/Button";
import type { ConstellationResult } from "@/lib/api";
import { GRAPH_HEIGHT, hiddenNote, KIND_BG, KIND_LABEL, KINDS } from "@/lib/constellation";
import { graphFallback, subscribeGraphFallback, type FallbackReason } from "@/lib/device";
import { useReducedMotion } from "@/lib/motion";
import { nodeFromHash, nodeKeyQuery } from "@/lib/search";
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

/**
 * Catches whatever the graph throws while rendering, including a chunk that
 * fails to load (offline, stale deploy), so the route shows the list instead of
 * its error page.
 */
class GraphBoundary extends Component<{ onError: (e: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const WHY: Record<FallbackReason, string> = {
  "low-end": "Showing the list: it's lighter on this device.",
  "no-webgl": "Showing the list: this browser can't draw the graph.",
  "reduced-motion": "Showing the list because your device asks for reduced motion.",
};

const CHUNK_WHY = "Showing the list: the graph didn't load. Reload the page to try again.";

type Mode = "graph" | "list";
// Why the graph isn't drawn after trying: "chunk" = its code failed to load (a retry can't
// help: the rejected import is cached, so only a reload does); "render" = WebGL refused or lost.
type Failure = "chunk" | "render";

/**
 * Picks graph or list: the list on low-end devices, without WebGL2, or under
 * prefers-reduced-motion; the user can switch either way. Before hydration the
 * device is unknown, so the graph's space is reserved and nothing is faked.
 * If the graph fails anyway (chunk won't load, WebGL refused or lost), it falls
 * back to the list with a note; "View as graph" tries again after a WebGL failure,
 * and "Reload the page" is offered when the chunk itself didn't load.
 */
export function ConstellationLoader({ data, initialMode }: { data: ConstellationResult; initialMode?: Mode }) {
  // "none" = draw the graph; undefined = not known yet (server / first paint).
  const reason = useSyncExternalStore(
    subscribeGraphFallback,
    () => graphFallback() ?? "none",
    () => undefined,
  );
  const reduceMotion = useReducedMotion();
  // ?view=list (initialMode) starts as the list, as if the user had chosen it; the toggle still works.
  const [choice, setChoice] = useState<Mode | null>(initialMode ?? null);
  const [failed, setFailed] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0); // remounts the boundary on a retry
  const fail = useCallback(() => setFailed("render"), []);
  const chunkFail = useCallback(() => setFailed("chunk"), []);
  // #node=<kind>:<key> (from search): focus that node, on load and on every hashchange.
  const [focus, setFocus] = useState<{ id: string | null; n: number }>({ id: null, n: 0 });
  useEffect(() => {
    const read = () => setFocus((f) => ({ id: nodeFromHash(window.location.hash), n: f.n + 1 }));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (data.suppressed) return <SuppressedNotice cohortSize={null} kMin={5} />;

  const auto: Mode | null = reason === undefined ? null : reason === "none" ? "graph" : "list";
  const mode = failed ? "list" : (choice ?? auto);
  const why = failed === "chunk" ? CHUNK_WHY : failed ? WHY["no-webgl"] : choice === null && reason && reason !== "none" ? WHY[reason] : null;
  const toggle = () => {
    if (failed === "chunk") {
      window.location.reload();
    } else if (mode === "list") {
      setFailed(null);
      setAttempt((n) => n + 1);
      setChoice("graph");
    } else {
      setChoice("list");
    }
  };
  const note = hiddenNote(data.hidden_edges);
  const missing = focus.id !== null && !data.nodes.some((n) => n.id === focus.id);
  const missingQuery = missing && focus.id ? nodeKeyQuery(focus.id) : null;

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
        <Button variant="secondary" onClick={toggle}>
          {failed === "chunk" ? "Reload the page" : mode === "list" ? "View as graph" : "View as list"}
        </Button>
      </div>

      {mode === "list" && why && <p className="text-sm text-ink-muted">{why}</p>}
      {missing && (
        <p className="text-sm text-ink-muted">
          This name isn&apos;t drawn here — the Constellation shows the 120 most-shared names.
          {missingQuery && (
            <>
              {" "}
              <a href={`/search?q=${encodeURIComponent(missingQuery)}`} className="font-medium text-ink underline underline-offset-2">
                Search for it
              </a>
              .
            </>
          )}
        </p>
      )}

      {mode === null ? (
        <GraphSpace />
      ) : mode === "graph" ? (
        <GraphBoundary key={attempt} onError={chunkFail}>
          <Constellation
            data={data}
            reducedMotion={reduceMotion !== false}
            onFail={fail}
            focusId={focus.id}
            focusNonce={focus.n}
          />
        </GraphBoundary>
      ) : (
        <ConstellationList data={data} focusId={focus.id} focusNonce={focus.n} />
      )}

      {note && <p className="text-sm text-ink-muted">{note}</p>}
    </div>
  );
}
