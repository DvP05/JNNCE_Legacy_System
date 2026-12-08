"use client";

// The Legacy Constellation graph. Loaded only through ConstellationLoader's
// next/dynamic(ssr:false) import, so sigma / graphology / forceatlas2 stay in
// this route's async chunk.
import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import Sigma from "sigma";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ConstellationPanel } from "@/components/ConstellationPanel";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import type { ConstellationResult } from "@/lib/api";
import {
  connectionsOf,
  GRAPH_HEIGHT,
  KIND_BG,
  KINDS,
  KIND_LABEL,
  kindColor,
  searchNodes,
  topLabelled,
} from "@/lib/constellation";
import { tokens, type Theme } from "@/lib/tokens";
import { cn } from "@/lib/utils";

const LABELLED = 25; // nodes labelled at rest, by people
const ITERATIONS = 500; // ForceAtlas2 steps (then it stops) …
const SPREAD_ITERATIONS = 200; // … plus these with adjustSizes
const SIZE_MIN = 4; // node radius range
const SIZE_MAX = 18;
const PICK_PAD = 20; // ≥44px target around every node, even at SIZE_MIN × the 0.6 phone scale
const FOCUS_RATIO = 0.7; // camera zoom when focusing a node
const DIM = 0.15; // opacity of nodes outside the focus
const LABEL_PX = 13; // label font size
const CHAR_EM = 0.56; // average glyph width (Inter 500), for label boxes
const LAYOUT_SIZE = 3; // node size multiplier used only by the layout
const LABEL_ROOM = 4; // layout room per label character (labelled nodes)
const RING = 1.2; // unlinked nodes sit on a ring this far out (× the core's radius)

type NodeAttrs = {
  id: string;
  x: number;
  y: number;
  size: number;
  label: string;
  kind: ConstellationResult["nodes"][number]["kind"];
  color: string;
  labelled: boolean;
};
type Box = { l: number; r: number; t: number; b: number };
type EdgeAttrs = { s: string; t: string; size: number; weight: number };

// ---- theme: follows the `dark` class on <html> (ThemeToggle / bootstrap) -------

function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
}
const readTheme = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");
function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => "light");
}

// ---- side panel from lg, bottom sheet below (no matchMedia: assume wide) -------

const WIDE_QUERY = "(min-width: 1024px)";
function subscribeWide(cb: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const mql = window.matchMedia(WIDE_QUERY);
  mql.addEventListener?.("change", cb);
  return () => mql.removeEventListener?.("change", cb);
}
const readWide = () => typeof window.matchMedia !== "function" || window.matchMedia(WIDE_QUERY).matches;
const readCoarse = () => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

// ---- graph + layout -----------------------------------------------------------

/**
 * ForceAtlas2 (fixed iterations, then stop) on the linked nodes only. Unlinked
 * nodes would be flung to the far rim by FA2's degree-weighted repulsion and
 * shrink everything else to fit, so they go on a ring just outside the linked
 * core instead, grouped by kind, most people first.
 */
function layout(g: Graph<NodeAttrs, EdgeAttrs>) {
  const core = new Graph<NodeAttrs, EdgeAttrs>({ type: "undirected" });
  const loose: string[] = [];
  // Layout-only sizes are inflated so adjustSizes leaves room around each node,
  // and more around the labelled ones (roughly half their label's length).
  g.forEachNode((id, a) => {
    if (g.degree(id) === 0) return void loose.push(id);
    const room = a.labelled ? Math.max(a.size * LAYOUT_SIZE, a.label.length * LABEL_ROOM) : a.size * LAYOUT_SIZE;
    core.addNode(id, { ...a, size: room });
  });
  g.forEachEdge((_e, a, s, t) => core.addEdge(s, t, { ...a }));
  if (core.order > 0) {
    const settings = {
      ...forceAtlas2.inferSettings(core),
      outboundAttractionDistribution: true, // hubs don't swallow their neighbours
      edgeWeightInfluence: 0, // every edge is ≥5 people; weights would only knot the hubs
      gravity: 1,
      scalingRatio: 20,
      barnesHutOptimize: core.order > 200, // exact forces are cheap at this size
    };
    // Settle the shape, then a short pass with adjustSizes to push discs apart
    // (FA2's recommended order). Fixed counts: the layout always stops.
    forceAtlas2.assign(core, { iterations: ITERATIONS, settings });
    forceAtlas2.assign(core, { iterations: SPREAD_ITERATIONS, settings: { ...settings, adjustSizes: true } });
    core.forEachNode((id, a) => g.mergeNodeAttributes(id, { x: a.x, y: a.y }));
  }
  if (loose.length === 0) return;
  let cx = 0;
  let cy = 0;
  core.forEachNode((_id, a) => {
    cx += a.x / core.order;
    cy += a.y / core.order;
  });
  let r = 1;
  core.forEachNode((_id, a) => {
    r = Math.max(r, Math.hypot(a.x - cx, a.y - cy));
  });
  const rank = (id: string) => KINDS.indexOf(g.getNodeAttribute(id, "kind"));
  loose
    .sort((a, b) => rank(a) - rank(b) || g.getNodeAttribute(b, "size") - g.getNodeAttribute(a, "size") || a.localeCompare(b))
    .forEach((id, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / loose.length;
      g.mergeNodeAttributes(id, { x: cx + RING * r * Math.cos(angle), y: cy + RING * r * Math.sin(angle) });
    });
}

/** Nodes sized by people (sqrt), seeded on a spiral (deterministic), then laid out. */
export function buildGraph(data: ConstellationResult): Graph<NodeAttrs, EdgeAttrs> {
  const g = new Graph<NodeAttrs, EdgeAttrs>({ type: "undirected" });
  const labelled = topLabelled(data.nodes, LABELLED);
  const people = data.nodes.map((n) => n.people);
  const lo = Math.min(...people);
  const span = Math.max(1, Math.max(...people) - lo);
  // Deterministic seed (golden-angle spiral, people desc): the same data
  // always lays out the same way.
  [...data.nodes]
    .sort((a, b) => b.people - a.people || a.id.localeCompare(b.id))
    .forEach((n, i) => {
      const r = Math.sqrt(i + 1);
      const a = i * 2.39996;
      g.addNode(n.id, {
        id: n.id,
        x: r * Math.cos(a),
        y: r * Math.sin(a),
        size: SIZE_MIN + (SIZE_MAX - SIZE_MIN) * Math.sqrt((n.people - lo) / span),
        label: n.name,
        kind: n.kind,
        color: kindColor(n.kind, "light"),
        labelled: labelled.has(n.id),
      });
    });
  const weights = data.edges.map((e) => e.people);
  const wlo = Math.min(...weights);
  const wspan = Math.max(1, Math.max(...weights) - wlo);
  for (const e of data.edges) {
    if (!g.hasNode(e.source) || !g.hasNode(e.target) || g.hasEdge(e.source, e.target)) continue;
    g.addEdge(e.source, e.target, {
      s: e.source,
      t: e.target,
      weight: e.people,
      size: 0.5 + 2.5 * ((e.people - wlo) / wspan),
    });
  }
  layout(g);
  return g;
}

// ---- component ------------------------------------------------------------------

/**
 * Nodes = roles, courses, skills, companies and project areas shared by ≥5
 * seniors; edges = pairs shared by ≥5. Click/tap a node (or pick it in the
 * search) to focus it and open its panel; Esc, a press outside, an empty-canvas
 * click or Close dismisses. Counts are exactly the API's.
 *
 * Focus: opening moves it to the panel heading; closing returns it to the
 * search box (on touch screens a tap that closes leaves it, so no keyboard pops up).
 * `onFail` is called if the renderer can't start or its WebGL context is lost;
 * the loader then shows the list.
 */
export function Constellation({
  data,
  reducedMotion,
  onFail,
  focusId = null,
  focusNonce = 0,
}: {
  data: ConstellationResult;
  reducedMotion: boolean;
  onFail?: (error: unknown) => void;
  /** A node to open on arrival (/explore#node=…); focusNonce asks again for the same one. */
  focusId?: string | null;
  focusNonce?: number;
}) {
  const theme = useTheme();
  const wide = useSyncExternalStore(subscribeWide, readWide, () => true);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const failRef = useRef(onFail);
  failRef.current = onFail;
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma<NodeAttrs, EdgeAttrs> | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const graph = useMemo(() => buildGraph(data), [data]);
  const byId = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data]);
  const matches = useMemo(() => searchNodes(data.nodes, query), [data, query]);

  // What the style functions read; kept in refs so the renderer is built once.
  const view = useRef({
    theme,
    selected: null as string | null,
    near: new Set<string>(),
    found: new Set<string>(),
    shown: new Map<string, "left" | "right">(), // labels that fit at this zoom, and their side
    scale: 1, // node sizes shrink on narrow canvases (phones)
  });
  const motion = useRef(reducedMotion);
  motion.current = reducedMotion;

  const select = useCallback(
    (id: string) => {
      const s = sigmaRef.current;
      setSelected(id);
      setQuery("");
      view.current.selected = id;
      view.current.near = new Set(graph.hasNode(id) ? graph.neighbors(id) : []);
      view.current.found = new Set();
      s?.refresh();
      const d = s?.getNodeDisplayData(id);
      if (s && d) {
        const cam = s.getCamera();
        void cam.animate(
          { x: d.x, y: d.y, ratio: Math.min(cam.ratio ?? 1, FOCUS_RATIO) },
          { duration: motion.current ? 0 : 400 },
        );
      }
    },
    [graph],
  );

  /** Close the panel. focus: "search" returns focus to the search box; "pointer" does too, except on touch screens. */
  const dismiss = useCallback((focus: "search" | "pointer" | "keep" = "keep") => {
    setSelected(null);
    view.current.selected = null;
    view.current.near = new Set();
    sigmaRef.current?.refresh();
    if (focus === "search" || (focus === "pointer" && !readCoarse())) {
      rootRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    }
  }, []);

  // Opening (from the canvas, the search or a connection) moves focus to the panel.
  useEffect(() => {
    if (selected) headingRef.current?.focus({ preventScroll: true });
  }, [selected]);

  // The renderer: built once per graph, killed on unmount.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const v = view.current;
    const focusSet = () => v.selected !== null || v.found.size > 0;
    const inFocus = (id: string) =>
      v.selected !== null ? id === v.selected || v.near.has(id) : v.found.size === 0 || v.found.has(id);
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";

    // WebGL can still refuse here (GPU blocklist, context limits) even though
    // the loader's probe passed: report it instead of taking the page down.
    let s: Sigma<NodeAttrs, EdgeAttrs>;
    try {
      s = new Sigma<NodeAttrs, EdgeAttrs>(graph, el, {
        settings: {
          gestureTarget: "shared", // one finger / plain wheel still scroll the page
          nodePickingPadding: PICK_PAD,
          itemSizesReference: "screen", // sizes in CSS px, whatever the layout's extent
          enableCameraRotation: false,
          enableCameraMouseRotation: false,
          minCameraRatio: 0.1,
          maxCameraRatio: 2,
          stagePadding: 40,
          minEdgeThickness: 0.8,
        },
        styles: {
          stage: { cursor: "grab" },
          nodes: {
            x: { attribute: "x" },
            y: { attribute: "y" },
            size: (a, st) => a.size * v.scale + (st.isHovered || a.id === v.selected ? 2 : 0),
            color: (a) => kindColor(a.kind, v.theme),
            opacity: (a) => (focusSet() && !inFocus(a.id) ? DIM : 1),
            label: { attribute: "label" },
            labelColor: () => tokens[v.theme].ink,
            labelSize: LABEL_PX,
            labelFont: `500 ${family}`,
            labelPosition: (a) => v.shown.get(a.id) ?? "right",
            labelVisibility: (a, st) => (st.isHovered || v.shown.has(a.id) ? "visible" : "hidden"),
            backdropVisibility: "hidden", // sigma's default hover backdrop has a blurred shadow (no glow here)
            zIndex: (a, st) => (st.isHovered || a.id === v.selected ? 2 : inFocus(a.id) ? 1 : 0),
            cursor: "pointer",
          },
          edges: {
            size: (a) => (v.selected !== null && (a.s === v.selected || a.t === v.selected) ? a.size + 1 : a.size),
            color: (a) =>
              v.selected !== null && (a.s === v.selected || a.t === v.selected)
                ? tokens[v.theme].ink
                : tokens[v.theme]["ink-muted"],
            opacity: (a) => {
              if (v.selected !== null) return a.s === v.selected || a.t === v.selected ? 0.45 : 0.04;
              if (v.found.size > 0) return v.found.has(a.s) || v.found.has(a.t) ? 0.3 : 0.04;
              return 0.22;
            },
          },
        },
      });
    } catch (e) {
      failRef.current?.(e);
      return;
    }
    // A lost context (driver reset, too many contexts) is final for us too.
    const lost = (e: Event) => failRef.current?.(e);
    el.addEventListener("webglcontextlost", lost, true);
    s.on("clickNode", ({ node }) => select(node));
    s.on("clickStage", () => dismiss("pointer"));
    const fitScale = () => {
      v.scale = Math.min(1, Math.max(0.6, s.getDimensions().width / 760));
    };
    fitScale();
    s.on("resize", () => {
      fitScale();
      s.refresh();
    });

    // Labels: candidates in priority order — the selected node then its
    // neighbours, else the search matches, else the top nodes by people — each
    // kept only if its box (right of the dot, else left) clears the labels
    // already placed and the other dots. Re-run after every render (zooming in
    // frees room); refresh only when the result changes.
    const bySize = (x: string, y: string) =>
      graph.getNodeAttribute(y, "size") - graph.getNodeAttribute(x, "size") || x.localeCompare(y);
    const top = graph.filterNodes((_id, a) => a.labelled).sort(bySize);
    const candidates = () =>
      v.selected !== null
        ? [v.selected, ...[...v.near].sort(bySize)]
        : v.found.size > 0
          ? [...v.found].sort(bySize)
          : top;
    s.on("afterRender", () => {
      const discs = graph.mapNodes((id, a) => ({ id, ...s.graphToViewport({ x: a.x, y: a.y }), r: a.size * v.scale }));
      const width = s.getDimensions().width;
      const placed: Box[] = [];
      const next = new Map<string, "left" | "right">();
      for (const [i, id] of candidates().entries()) {
        const a = graph.getNodeAttributes(id);
        const p = s.graphToViewport({ x: a.x, y: a.y });
        const w = 4 + a.label.length * LABEL_PX * CHAR_EM;
        const t = p.y - LABEL_PX * 0.7;
        const b = p.y + LABEL_PX * 0.7;
        const r = a.size * v.scale;
        const fits = (box: Box) =>
          box.l >= 4 &&
          box.r <= width - 4 &&
          placed.every((q) => box.r + 4 < q.l || box.l > q.r + 4 || box.b < q.t || box.t > q.b) &&
          // Clear of other dots' cores (grazing a rim is fine).
          discs.every(
            (d) =>
              d.id === id ||
              Math.hypot(d.x - Math.max(box.l, Math.min(d.x, box.r)), d.y - Math.max(box.t, Math.min(d.y, box.b))) >
                d.r * 0.6,
          );
        const right = { l: p.x + r + 2, r: p.x + r + 2 + w, t, b };
        const left = { l: p.x - r - 2 - w, r: p.x - r - 2, t, b };
        // The selected node is always labelled.
        const side = fits(right) ? "right" : fits(left) ? "left" : i === 0 && v.selected !== null ? "right" : null;
        if (side) {
          placed.push(side === "right" ? right : left);
          next.set(id, side);
        }
      }
      if (next.size !== v.shown.size || [...next].some(([id, side]) => v.shown.get(id) !== side)) {
        v.shown = next;
        s.refresh();
      }
    });
    sigmaRef.current = s;
    return () => {
      el.removeEventListener("webglcontextlost", lost, true);
      s.kill();
      sigmaRef.current = null;
    };
  }, [graph, select, dismiss]);

  // #node= from search: open that node the way a click would (after the renderer exists).
  useEffect(() => {
    if (focusId && byId.has(focusId)) select(focusId);
  }, [focusId, focusNonce, byId, select]);

  // Theme switch: re-evaluate colours.
  useEffect(() => {
    view.current.theme = theme;
    sigmaRef.current?.refresh();
  }, [theme]);

  // Typing filters: matches stay lit and labelled, the rest dims.
  useEffect(() => {
    view.current.found = new Set(matches.map((n) => n.id));
    sigmaRef.current?.refresh();
  }, [matches]);

  // While a node is selected: Esc anywhere, or a press outside, dismisses.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss("search");
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      if (rootRef.current && !rootRef.current.contains(target)) {
        // A press on another control lets that control take focus.
        dismiss(target.closest?.(FOCUSABLE) ? "keep" : "pointer");
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [selected, dismiss]);

  const node = selected ? byId.get(selected) : undefined;
  const resetView = () => {
    dismiss();
    void sigmaRef.current?.getCamera().reset({ duration: reducedMotion ? 0 : 300 });
  };

  return (
    <div
      ref={rootRef}
      // Below lg the open sheet covers the bottom half: room to scroll everything above it into view.
      className={cn("min-w-0 space-y-4", node && "max-lg:pb-[50vh]")}
      data-testid="constellation-graph"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-0 flex-1 basis-64">
          <Field
            type="search"
            label="Find in the constellation"
            placeholder="A role, course, skill, company…"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches[0]) {
                e.preventDefault();
                select(matches[0].id);
              } else if (e.key === "Escape") {
                setQuery("");
              }
            }}
          />
          {query.trim() !== "" && (
            <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-md border border-rule bg-card p-1 shadow-sm">
              {matches.length > 0 ? (
                <ul aria-label="Matches">
                  {matches.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => select(n.id)}
                        className={cn(
                          "flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-sm text-ink",
                          "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none",
                          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        )}
                      >
                        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-[2px]", KIND_BG[n.kind])} />
                        <span className="min-w-0 flex-1 break-words">{n.name}</span>
                        <span className="shrink-0 font-mono text-xs text-ink-muted">{`${KIND_LABEL[n.kind]} · ${n.people}`}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-2 py-3 text-sm text-ink-muted">Nothing by that name in the constellation.</p>
              )}
            </div>
          )}
        </div>
        <Button variant="secondary" onClick={resetView}>
          Reset view
        </Button>
      </div>

      <div className="min-w-0 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-4">
        <div
          ref={stageRef}
          role="img"
          aria-label={`Constellation of ${data.nodes.length} roles, courses, skills, companies and project areas. Use the search, or View as list, to read it as text.`}
          className={cn("relative min-w-0 overflow-hidden rounded-lg border border-rule bg-paper dark:bg-card", GRAPH_HEIGHT)}
        />

        {node ? (
          <ConstellationPanel
            node={node}
            connections={connectionsOf(data, node.id)}
            onSelect={select}
            onClose={() => dismiss("search")}
            headingRef={headingRef}
            dialog={!wide}
            className={cn(
              // Bottom sheet below lg; a side panel beside the graph from lg.
              "fixed inset-x-0 bottom-0 z-40 max-h-[50vh] overflow-y-auto border-t border-rule bg-card p-4",
              "lg:static lg:z-auto lg:max-h-[600px] lg:rounded-lg lg:border lg:p-5",
            )}
          />
        ) : (
          <div className="hidden rounded-lg border border-rule bg-card p-5 lg:block">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">How to read it</p>
            <p className="mt-3 text-sm text-ink">
              Each dot is a role, course, skill, company or project area at least 5 seniors share. Bigger dots, more
              seniors. A line joins two dots when at least 5 seniors had both.
            </p>
            <p className="mt-3 text-sm text-ink">
              Dots on the outer ring aren&apos;t linked to any other by 5 or more seniors.
            </p>
            <p className="mt-3 text-sm text-ink-muted">
              Click a dot to see what its seniors also had. Ctrl + scroll (two fingers on a phone) to zoom.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
