"use client";

import { sankey, type SankeyLink, type SankeyNode } from "d3-sankey";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { RiverTable, STAGE_NAMES } from "@/components/RiverTable";
import { SuppressedNotice } from "@/components/SuppressedNotice";
import { Button } from "@/components/ui/Button";
import type { RiverNode, RiverResult } from "@/lib/api";
import { cn } from "@/lib/utils";

// Stage colours from the chart palette (/.ux-profile.md): the path orange starts
// the river, teal for internships, maroon for outcomes (maroon = roles in charts).
// Full class strings so Tailwind sees them; the tokens switch in dark mode.
const STAGE_FILL = { 1: "fill-chart-1", 2: "fill-chart-3", 3: "fill-chart-2" } as const;
const STAGE_STROKE = { 1: "stroke-chart-1", 2: "stroke-chart-3", 3: "stroke-chart-2" } as const;
const STAGE_BG = { 1: "bg-chart-1", 2: "bg-chart-3", 3: "bg-chart-2" } as const;

const LINK_OPACITY = 0.35;
const LINK_OPACITY_HL = 0.8;
const NODE_W = 14;
const HIT = 48; // minimum hit area (viewBox units) around a node: ≥44px tap target
const WIDE_QUERY = "(min-width: 768px)";

type Orientation = "horizontal" | "vertical";
type L = { source: string; target: string; people: number; value: number };
type N = RiverNode;
type LaidNode = SankeyNode<N, L>;
type LaidLink = SankeyLink<N, L>;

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

// ---- layout ------------------------------------------------------------------

type Geometry = {
  w: number;
  h: number;
  nodes: LaidNode[];
  links: LaidLink[];
  font: number;
};

/**
 * d3-sankey always flows along x. For the vertical layout we lay out in a
 * transposed space (layout x = page y) and swap coordinates when drawing.
 */
function layout(data: RiverResult, o: Orientation): Geometry {
  const perStage = Math.max(1, ...[1, 2, 3].map((s) => data.nodes.filter((n) => n.stage === s).length));
  const horizontal = o === "horizontal";
  const w = horizontal ? 960 : 360;
  const h = horizontal ? Math.min(560, Math.max(280, perStage * 76)) : 540;
  const extent: [[number, number], [number, number]] = horizontal
    ? [[184, 8], [w - 196, h - 8]] // label gutters left (stage 1) and right (stage 3)
    : [[34, 0], [h - 34, w]]; // label rows above stage 1 and below stage 3
  const gen = sankey<N, L>()
    .nodeId((n) => n.id)
    .nodeAlign((n) => n.stage - 1)
    .nodeWidth(NODE_W)
    .nodePadding(horizontal ? 22 : 16)
    .nodeSort(null) // keep the API's order: people desc within a stage
    .extent(extent);
  const graph = gen({
    nodes: data.nodes.map((n) => ({ ...n })),
    links: data.links.map((l) => ({ ...l, value: l.people })),
  });
  return { w, h, nodes: graph.nodes, links: graph.links, font: 14 };
}

/** Node box in page coordinates. */
function box(n: LaidNode, o: Orientation) {
  const [x0, x1, y0, y1] = [n.x0 ?? 0, n.x1 ?? 0, n.y0 ?? 0, n.y1 ?? 0];
  return o === "horizontal"
    ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
    : { x: y0, y: x0, w: y1 - y0, h: x1 - x0 };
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

function fit(text: string, maxChars: number) {
  const max = Math.max(4, Math.floor(maxChars));
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Where a node's label goes, and how many characters fit there. */
function labelSpot(n: LaidNode, o: Orientation, g: Geometry) {
  const b = box(n, o);
  const charW = g.font * 0.56;
  const digits = String(n.people).length + 1;
  if (o === "horizontal") {
    const y = b.y + b.h / 2;
    if (n.stage === 1) return { x: b.x - 10, y, anchor: "end" as const, max: (b.x - 10) / charW - digits };
    const room = n.stage === 3 ? g.w - b.x - b.w - 10 : 280;
    return { x: b.x + b.w + 10, y, anchor: "start" as const, max: room / charW - digits };
  }
  const y = n.stage === 1 ? b.y - 9 : b.y + b.h + g.font + 5;
  const left = b.x + b.w / 2 < g.w / 2;
  return left
    ? { x: b.x, y, anchor: "start" as const, max: (g.w - b.x) / charW - digits }
    : { x: b.x + b.w, y, anchor: "end" as const, max: (b.x + b.w) / charW - digits };
}

// ---- component -----------------------------------------------------------------

/**
 * River of Paths: first project area → first internship → first outcome, as a
 * Sankey. Hover/focus a node to light its flows; with a role (highlight_role_key)
 * the flows into that role's node are lit. Counts are exactly the API's.
 */
export function River({ data, roleName }: { data: RiverResult; roleName?: string }) {
  const orientation = useOrientation();
  const [active, setActive] = useState<string | null>(null);
  const [tableOpen, setTableOpen] = useState(false);
  const tableId = useId();

  const geo = useMemo(
    () => (orientation && !data.suppressed ? layout(data, orientation) : null),
    [data, orientation],
  );

  if (data.suppressed) return <SuppressedNotice cohortSize={data.total_people} kMin={5} />;

  const roleNode = data.highlight_role_key
    ? data.nodes.find((n) => n.stage === 3 && n.role_key === data.highlight_role_key)
    : undefined;
  // Lit flows: the hovered/focused node's links, else the links into the role's node.
  const focus = active ?? roleNode?.id ?? null;
  const lit = (l: LaidLink) =>
    focus !== null && ((l.source as LaidNode).id === focus || (l.target as LaidNode).id === focus);

  const activeNode = active && geo ? geo.nodes.find((n) => n.id === active) : undefined;
  const hidden = data.hidden_links;

  return (
    <div className="min-w-0 space-y-4">
      <ul className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Stages">
        {([1, 2, 3] as const).map((s) => (
          <li key={s} className="flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
            <span aria-hidden="true" className={cn("size-2.5 rounded-[2px]", STAGE_BG[s])} />
            {`0${s} ${STAGE_NAMES[s]}`}
          </li>
        ))}
      </ul>

      <div className="relative min-w-0 rounded-lg border border-rule bg-card p-2 sm:p-5">
        {!geo || !orientation ? (
          // Pre-hydration: reserve the chart's space (no loader, no layout shift).
          <div aria-hidden="true" className="aspect-[360/540] md:aspect-[960/300]" />
        ) : (
          <svg
            data-orientation={orientation}
            viewBox={`0 0 ${geo.w} ${geo.h}`}
            role="group"
            aria-label={`River of paths, ${data.branch_code}: project area, then first internship, then first outcome`}
            className="block h-auto w-full overflow-visible"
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
                    const b = box(n, orientation);
                    const spot = labelSpot(n, orientation, geo);
                    const hw = Math.max(HIT, b.w);
                    const hh = Math.max(HIT, b.h);
                    return (
                      <g
                        key={n.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${n.label}: ${n.people} seniors`}
                        data-y={Math.round(b.y)}
                        className="group cursor-default outline-none"
                        onMouseEnter={() => setActive(n.id)}
                        onMouseLeave={() => setActive((a) => (a === n.id ? null : a))}
                        onFocus={() => setActive(n.id)}
                        onBlur={() => setActive((a) => (a === n.id ? null : a))}
                        onClick={() => setActive(n.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setActive(null);
                        }}
                      >
                        <rect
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
                        <text
                          x={spot.x}
                          y={spot.y}
                          textAnchor={spot.anchor}
                          dominantBaseline={orientation === "horizontal" ? "middle" : "auto"}
                          fontSize={geo.font}
                          strokeWidth={3}
                          strokeLinejoin="round"
                          className="pointer-events-none fill-ink stroke-card [paint-order:stroke]"
                          aria-hidden="true"
                        >
                          <tspan className={cn("font-medium", n.id === roleNode?.id && "font-bold")}>
                            {fit(n.label, spot.max)}
                          </tspan>
                          <tspan dx={6} className="fill-ink-muted font-mono">
                            {n.people}
                          </tspan>
                        </text>
                      </g>
                    );
                  })}
              </g>
            ))}
          </svg>
        )}

        {activeNode && geo && orientation && <Tooltip node={activeNode} geo={geo} o={orientation} />}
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

/** Visual tooltip for the hovered/focused node (the node's aria-label already says it). */
function Tooltip({ node, geo, o }: { node: LaidNode; geo: Geometry; o: Orientation }) {
  const b = box(node, o);
  const cx = ((b.x + b.w / 2) / geo.w) * 100;
  const top = (b.y / geo.h) * 100;
  // Keep it inside the chart: hug the left/right edge near the sides.
  const shiftX = cx < 25 ? "0%" : cx > 75 ? "-100%" : "-50%";
  return (
    <div
      data-testid="river-tooltip"
      aria-hidden="true"
      className="pointer-events-none absolute z-10 w-max max-w-[14rem] rounded-md border border-rule bg-card px-3 py-2 shadow-sm"
      style={{ left: `${cx}%`, top: `${top}%`, transform: `translate(${shiftX}, calc(-100% - 8px))` }}
    >
      <p className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
        {STAGE_NAMES[node.stage]}
      </p>
      <p className="break-words font-medium text-ink">{node.label}</p>
      <p className="text-sm text-ink-muted">{`${node.people} seniors`}</p>
    </div>
  );
}
