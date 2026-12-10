"use client";

import { sankey, type SankeyLink, type SankeyNode } from "d3-sankey";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from "react";
import { RiverTable, STAGE_NAMES } from "@/components/RiverTable";
import { SuppressedNotice } from "@/components/SuppressedNotice";
import { Button } from "@/components/ui/Button";
import type { RiverNode, RiverResult } from "@/lib/api";
import { cn } from "@/lib/utils";
import { branchLabel } from "@/lib/branches";

// Stage colours from the chart palette (/.ux-profile.md): the path orange starts
// the river, teal for internships, maroon for outcomes (maroon = roles in charts).
// Full class strings so Tailwind sees them; the tokens switch in dark mode.
const STAGE_FILL = { 1: "fill-chart-1", 2: "fill-chart-3", 3: "fill-chart-2" } as const;
const STAGE_STROKE = { 1: "stroke-chart-1", 2: "stroke-chart-3", 3: "stroke-chart-2" } as const;
const STAGE_BG = { 1: "bg-chart-1", 2: "bg-chart-3", 3: "bg-chart-2" } as const;

// The SVG is drawn at its rendered width (viewBox width = measured CSS width),
// so every size below is in CSS px at every viewport.
const LINK_OPACITY = 0.35;
const LINK_OPACITY_HL = 0.8;
const NODE_W = 14;
const HIT = 44; // tap target per node, CSS px, both axes
// Nodes sharing a stage are ≥ HIT apart, so centred HIT-sized targets never
// overlap: each reaches at most HIT/2 − size/2 past its bar, two of them ≤ HIT.
const PAD = HIT;
const EDGE = HIT / 2; // breadth inset so edge targets stay inside the SVG
const FONT = 13; // label px (≥12 at every width)
const CHAR = 0.6; // conservative average glyph width, in em
const LINE = 20; // label row height (vertical layout)
const FLOW = 180; // ribbon length between stage bars (vertical layout)
const GAP = 8; // min space between two labels
const MIN_FLOW_H = 220; // breadth left for the flows themselves (horizontal)
const MIN_FLOW_V = 100; // … (vertical, where breadth is the phone's width)
const WIDE_QUERY = "(min-width: 768px)";

type Orientation = "horizontal" | "vertical";
type L = { source: string; target: string; people: number; value: number };
type N = RiverNode;
type LaidNode = SankeyNode<N, L>;
type LaidLink = SankeyLink<N, L>;
type Box = { x: number; y: number; w: number; h: number };
export type LabelSpot = {
  x: number;
  y: number;
  anchor: "start" | "end";
  text: string;
  left: number;
  right: number;
};

// ---- viewport: ≥768px horizontal, otherwise stages stacked top → bottom -------

function subscribe(cb: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const mql = window.matchMedia(WIDE_QUERY);
  mql.addEventListener?.("change", cb);
  return () => mql.removeEventListener?.("change", cb);
}

function useOrientation(): Orientation | null {
  return useSyncExternalStore(
    subscribe,
    () =>
      typeof window.matchMedia !== "function" || window.matchMedia(WIDE_QUERY).matches
        ? "horizontal"
        : "vertical",
    () => null, // server: unknown until hydration (space is reserved, nothing is faked)
  );
}

/** The chart box's CSS width; 0 until measured. */
function useWidth(ref: RefObject<HTMLDivElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

// ---- layout ------------------------------------------------------------------

const perStageMax = (data: RiverResult) =>
  Math.max(1, ...[1, 2, 3].map((s) => data.nodes.filter((n) => n.stage === s).length));

/**
 * Breadth that lets d3-sankey keep the full HIT padding between `perStage`
 * nodes (it shrinks padding to span/(n-1) when the span is short), plus room
 * for the flows. The layout grows instead of squeezing tap targets.
 */
const breadthFor = (perStage: number, minFlow: number) => (perStage - 1) * PAD + 2 * EDGE + minFlow;

/** Pre-hydration height estimates (px) for the reserved space. */
const VERTICAL_H_ESTIMATE = 8 + LINE + 3 * NODE_W + 2 * FLOW + LINE + 8 + 8;
const horizontalHeight = (perStage: number) => Math.max(300, breadthFor(perStage, MIN_FLOW_H));

type Geometry = {
  w: number;
  h: number;
  nodes: LaidNode[];
  links: LaidLink[];
  boxes: Map<string, Box>;
  labels: Map<string, LabelSpot>;
};

const textWidth = (text: string, people: number) =>
  (text.length + String(people).length) * FONT * CHAR + 6;

/** Truncate a label (with its count) to fit `room` px; full text is in aria-label, tooltip, table. */
function fit(label: string, people: number, room: number) {
  if (textWidth(label, people) <= room) return label;
  const chars = Math.floor((room - 6) / (FONT * CHAR)) - String(people).length;
  const max = Math.max(4, chars);
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/**
 * d3-sankey lays out breadth (spread of nodes within a stage). The flow axis
 * (where each stage sits) is set here, so the vertical layout can leave room for
 * however many label rows each stage needs. Coordinates are layout-space:
 * x = flow axis, y = breadth; the vertical layout swaps them when drawing.
 */
function layout(data: RiverResult, o: Orientation, w: number): Geometry {
  const horizontal = o === "horizontal";
  const perStage = perStageMax(data);
  // Horizontal: breadth is height, so it grows freely. Vertical: breadth is the
  // width; past ~6 nodes a stage outgrows a phone and the chart box scrolls
  // sideways on its own (the page never does).
  const breadth = horizontal ? horizontalHeight(perStage) : Math.max(w, breadthFor(perStage, MIN_FLOW_V));
  const gen = sankey<N, L>()
    .nodeId((n) => n.id)
    .nodeAlign((n) => n.stage - 1)
    .nodeWidth(NODE_W)
    .nodePadding(PAD)
    .nodeSort(null) // keep the API's order: people desc within a stage
    .extent([
      [0, EDGE],
      [1000, breadth - EDGE],
    ]);
  const graph = gen({
    nodes: data.nodes.map((n) => ({ ...n })),
    links: data.links.map((l) => ({ ...l, value: l.people })),
  });
  const stage = (s: number) => graph.nodes.filter((n) => n.stage === s);
  const boxes = new Map<string, Box>();
  const labels = new Map<string, LabelSpot>();
  const place = (s: number, at: number) => {
    for (const n of stage(s)) {
      n.x0 = at;
      n.x1 = at + NODE_W;
    }
  };

  let h: number;
  if (horizontal) {
    // Label gutters left of stage 1 and right of stage 3, scaled to the width.
    const gutter = Math.round(Math.min(196, Math.max(120, w * 0.25)));
    const xs = [gutter, (w - NODE_W) / 2, w - gutter - NODE_W];
    [1, 2, 3].forEach((s, i) => place(s, xs[i]));
    h = breadth;
    for (const n of graph.nodes) {
      const y = ((n.y0 ?? 0) + (n.y1 ?? 0)) / 2;
      const x0 = n.x0 ?? 0;
      const x1 = n.x1 ?? 0;
      const right = n.stage === 1 ? x0 - GAP : n.stage === 2 ? xs[2] - GAP : w;
      const left = n.stage === 1 ? 0 : x1 + GAP;
      const text = fit(n.label, n.people, right - left);
      const tw = textWidth(text, n.people);
      labels.set(
        n.id,
        n.stage === 1
          ? { x: right, y, anchor: "end", text, left: right - tw, right }
          : { x: left, y, anchor: "start", text, left, right: left + tw },
      );
    }
  } else {
    // Stack labels into rows per stage so no two overlap.
    const rows = new Map<number, number>();
    const rowOf = new Map<string, number>();
    for (const s of [1, 2, 3]) {
      const taken: [number, number][][] = [];
      for (const n of [...stage(s)].sort((a, b) => (a.y0 ?? 0) - (b.y0 ?? 0))) {
        const b0 = n.y0 ?? 0;
        const b1 = n.y1 ?? 0;
        const text = fit(n.label, n.people, breadth);
        const tw = textWidth(text, n.people);
        // Left-aligned to the bar in the left half, right-aligned in the right
        // half; always kept inside the SVG.
        const want = (b0 + b1) / 2 < breadth / 2 ? b0 : b1 - tw;
        const left = Math.min(Math.max(0, want), Math.max(0, breadth - tw));
        const right = left + tw;
        let r = taken.findIndex((row) => row.every(([a, c]) => right + GAP <= a || left >= c + GAP));
        if (r < 0) r = taken.push([]) - 1;
        taken[r].push([left, right]);
        rowOf.set(n.id, r);
        labels.set(n.id, { x: left, y: 0, anchor: "start", text, left, right });
      }
      rows.set(s, Math.max(1, taken.length));
    }
    const bar1 = 8 + rows.get(1)! * LINE;
    const bar2 = bar1 + NODE_W + FLOW;
    const bar3 = bar2 + NODE_W + Math.max(FLOW, rows.get(2)! * LINE + 60);
    [bar1, bar2, bar3].forEach((at, i) => place(i + 1, at));
    h = bar3 + NODE_W + Math.max(HIT / 2, rows.get(3)! * LINE + 8);
    for (const n of graph.nodes) {
      const r = rowOf.get(n.id) ?? 0;
      const spot = labels.get(n.id)!;
      spot.y =
        n.stage === 1
          ? (n.x0 ?? 0) - 6 - r * LINE // rows above the stage-1 bar, nearest first
          : (n.x1 ?? 0) + FONT + 4 + r * LINE; // rows below the bar
    }
  }

  for (const n of graph.nodes) {
    const [x0, x1, y0, y1] = [n.x0 ?? 0, n.x1 ?? 0, n.y0 ?? 0, n.y1 ?? 0];
    boxes.set(
      n.id,
      horizontal ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: y0, y: x0, w: y1 - y0, h: x1 - x0 },
    );
  }
  return { w: horizontal ? w : breadth, h, nodes: graph.nodes, links: graph.links, boxes, labels };
}

/** A ribbon's centre line; drawn as a stroke with width = flow. */
function ribbon(l: LaidLink, o: Orientation) {
  const s = l.source as LaidNode;
  const t = l.target as LaidNode;
  const a = s.x1 ?? 0;
  const b = t.x0 ?? 0;
  const m = (a + b) / 2;
  const [p, q] = [l.y0 ?? 0, l.y1 ?? 0];
  return o === "horizontal"
    ? `M${a},${p}C${m},${p} ${m},${q} ${b},${q}`
    : `M${p},${a}C${p},${m} ${q},${m} ${q},${b}`;
}

// ---- component -----------------------------------------------------------------

/**
 * River of Paths: first project area → first internship → first outcome, as a
 * Sankey. Hover/focus a node to preview its flows; tap, click, Enter or Space
 * pins it (again, or Esc, to dismiss). With a role (highlight_role_key) the
 * flows into that role's node are lit. Counts are exactly the API's.
 */
export function River({ data, roleName }: { data: RiverResult; roleName?: string }) {
  const orientation = useOrientation();
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const measured = useWidth(boxRef);
  const [active, setActive] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const tableId = useId();

  // While pinned: Esc anywhere, or a press outside the River, dismisses.
  useEffect(() => {
    if (!pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActive(null);
        setPinned(false);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setActive(null);
        setPinned(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [pinned]);

  // 0 = not measured (hidden, or a test DOM): fall back to a typical width.
  const width = measured || (orientation === "vertical" ? 340 : 960);
  const geo = useMemo(
    () => (orientation && !data.suppressed ? layout(data, orientation, width) : null),
    [data, orientation, width],
  );

  if (data.suppressed) return <SuppressedNotice cohortSize={data.total_people} kMin={5} />;

  const roleNode = data.highlight_role_key
    ? data.nodes.find((n) => n.stage === 3 && n.role_key === data.highlight_role_key)
    : undefined;
  // Lit flows: the active (hovered/focused/pinned) node's links, else the links into the role's node.
  const focus = active ?? roleNode?.id ?? null;
  const lit = (l: LaidLink) =>
    focus !== null && ((l.source as LaidNode).id === focus || (l.target as LaidNode).id === focus);

  const preview = (id: string) => {
    if (pinned && active === id) return;
    setActive(id);
    setPinned(false);
  };
  const leave = (id: string) => {
    if (!pinned) setActive((a) => (a === id ? null : a));
  };
  const toggle = (id: string) => {
    if (pinned && active === id) {
      setActive(null);
      setPinned(false);
    } else {
      setActive(id);
      setPinned(true);
    }
  };
  const dismiss = () => {
    setActive(null);
    setPinned(false);
  };

  const activeNode = active && geo ? geo.nodes.find((n) => n.id === active) : undefined;
  const hidden = data.hidden_links;

  return (
    <div ref={rootRef} className="min-w-0 space-y-4">
      <ul className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Stages">
        {([1, 2, 3] as const).map((s) => (
          <li key={s} className="flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
            <span aria-hidden="true" className={cn("size-2.5 rounded-[2px]", STAGE_BG[s])} />
            {`0${s} ${STAGE_NAMES[s]}`}
          </li>
        ))}
      </ul>

      <div className="min-w-0 rounded-lg border border-rule bg-card p-2 sm:p-5">
        <div ref={boxRef} className="relative min-w-0 overflow-x-auto">
          {!geo || !orientation ? (
            // Pre-hydration: reserve the chart's space (no loader, no layout shift).
            <div
              aria-hidden="true"
              className="h-[var(--river-v)] md:h-[var(--river-h)]"
              style={
                {
                  "--river-v": `${VERTICAL_H_ESTIMATE}px`,
                  "--river-h": `${horizontalHeight(perStageMax(data))}px`,
                } as CSSProperties
              }
            />
          ) : (
            <svg
              data-orientation={orientation}
              viewBox={`0 0 ${geo.w} ${geo.h}`}
              width={geo.w}
              height={geo.h}
              role="group"
              aria-label={`River of paths, ${branchLabel(data.branch_code)}: project area, then first internship, then first outcome`}
              className="block max-w-none"
            >
              <g fill="none" aria-hidden="true">
                {[...geo.links]
                  .sort((a, b) => Number(lit(a)) - Number(lit(b))) // lit flows on top
                  .map((l) => {
                    const s = l.source as LaidNode;
                    const t = l.target as LaidNode;
                    const on = lit(l);
                    return (
                      <path
                        key={`${s.id}->${t.id}`}
                        data-link={`${s.id}->${t.id}`}
                        d={ribbon(l, orientation)}
                        strokeWidth={Math.max(1, l.width ?? 1)}
                        strokeOpacity={on ? LINK_OPACITY_HL : LINK_OPACITY}
                        className={cn(
                          "transition-[stroke-opacity] duration-150 motion-reduce:transition-none",
                          STAGE_STROKE[s.stage],
                          on && "river-link-highlight",
                        )}
                      />
                    );
                  })}
              </g>

              {([1, 2, 3] as const).map((stage) => (
                <g key={stage} role="group" aria-label={STAGE_NAMES[stage]}>
                  {geo.nodes
                    .filter((n) => n.stage === stage)
                    .map((n) => {
                      const b = geo.boxes.get(n.id)!;
                      const spot = geo.labels.get(n.id)!;
                      const hw = Math.max(HIT, b.w);
                      const hh = Math.max(HIT, b.h);
                      // The label sits beside the button, not inside it: the button's name is the
                      // full "Label: N seniors", and a truncated visible label inside it would not
                      // match that name (axe label-content-name-mismatch / WCAG 2.5.3).
                      return (
                        <Fragment key={n.id}>
                          <g
                            role="button"
                            tabIndex={0}
                            aria-label={`${n.label}: ${n.people} seniors`}
                            aria-pressed={pinned && active === n.id}
                            data-y={Math.round(b.y)}
                            className="group cursor-pointer outline-none"
                            onMouseEnter={() => preview(n.id)}
                            onMouseLeave={() => leave(n.id)}
                            onFocus={() => preview(n.id)}
                            onBlur={() => leave(n.id)}
                            onClick={() => toggle(n.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggle(n.id);
                              } else if (e.key === "Escape") {
                                dismiss();
                              }
                            }}
                          >
                            <rect
                              data-hit
                              x={b.x + b.w / 2 - hw / 2}
                              y={b.y + b.h / 2 - hh / 2}
                              width={hw}
                              height={hh}
                              fill="transparent"
                            />
                            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={2} className={STAGE_FILL[n.stage]} />
                            <rect
                              x={b.x - 4}
                              y={b.y - 4}
                              width={b.w + 8}
                              height={b.h + 8}
                              rx={4}
                              fill="none"
                              strokeWidth={2}
                              className="stroke-ink opacity-0 group-focus-visible:opacity-100"
                            />
                          </g>
                            <text
                              x={spot.x}
                              y={spot.y}
                              data-label-box={`${spot.left.toFixed(1)} ${spot.right.toFixed(1)} ${spot.y.toFixed(1)}`}
                              textAnchor={spot.anchor}
                              dominantBaseline={orientation === "horizontal" ? "middle" : "auto"}
                              fontSize={FONT}
                              strokeWidth={3}
                              strokeLinejoin="round"
                              className="pointer-events-none fill-ink stroke-card [paint-order:stroke]"
                              aria-hidden="true"
                            >
                              <tspan className={cn("font-medium", n.id === roleNode?.id && "font-bold")}>
                                {spot.text}
                              </tspan>
                              <tspan dx={6} className="fill-ink-muted font-mono">
                                {n.people}
                              </tspan>
                            </text>
                        </Fragment>
                      );
                    })}
                </g>
              ))}
            </svg>
          )}

          {activeNode && geo && <Tooltip node={activeNode} box={geo.boxes.get(activeNode.id)!} w={geo.w} />}
        </div>
      </div>

      {data.highlight_role_key && !roleNode && roleName && (
        <p className="max-w-[60ch] text-sm text-ink-muted">
          {`${roleName} isn't drawn on its own: its flows are grouped under “Other” or are too small to show.`}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {hidden > 0 ? (
          <p className="text-sm text-ink-muted">
            {`${hidden} smaller ${hidden === 1 ? "flow" : "flows"} hidden to protect privacy`}
          </p>
        ) : (
          <span />
        )}
        <Button
          variant="secondary"
          aria-expanded={tableOpen}
          aria-controls={tableId}
          onClick={() => setTableOpen((v) => !v)}
        >
          {tableOpen ? "Hide table" : "View as table"}
        </Button>
      </div>

      {/* Always in the accessibility tree; shown on demand. */}
      <div id={tableId} data-river-table className={cn(tableOpen ? "rounded-lg border border-rule bg-card p-5" : "sr-only")}>
        <RiverTable data={data} />
      </div>
    </div>
  );
}

/**
 * Visual tooltip for the active node (its aria-label already says the same).
 * Positioned in the SVG's own px space (the SVG is drawn 1:1) and kept inside
 * it: centred on the node, clamped to the sides, flipped below near the top.
 */
function Tooltip({ node, box: b, w }: { node: LaidNode; box: Box; w: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const left = Math.min(Math.max(0, b.x + b.w / 2 - tw / 2), Math.max(0, w - tw));
    const above = b.y - th - 8;
    setPos({ left, top: above >= 0 ? above : b.y + b.h + 8 });
  }, [b.x, b.y, b.w, b.h, w]);
  return (
    <div
      ref={ref}
      data-testid="river-tooltip"
      aria-hidden="true"
      className="pointer-events-none absolute z-10 w-max rounded-md border border-rule bg-card px-3 py-2 shadow-sm"
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        maxWidth: Math.min(224, w),
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <p className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
        {STAGE_NAMES[node.stage]}
      </p>
      <p className="break-words font-medium text-ink">{node.label}</p>
      <p className="text-sm text-ink-muted">{`${node.people} seniors`}</p>
    </div>
  );
}
