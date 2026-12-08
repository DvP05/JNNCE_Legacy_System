import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type Graph from "graphology";
import { vi } from "vitest";
import { Constellation } from "@/components/Constellation";
import type { ConstellationResult } from "@/lib/api";
import { kindColor } from "@/lib/constellation";
import { constellation } from "./fixtures/constellation";

type Handler = (payload: unknown) => void;
type Fake = {
  graph: Graph;
  container: HTMLElement;
  options: {
    settings?: Record<string, unknown>;
    styles: { nodes: { labelVisibility: (a: unknown, st: { isHovered: boolean }) => string } };
  };
  handlers: Map<string, Handler>;
  camera: { animate: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn> };
  refresh: ReturnType<typeof vi.fn>;
  kill: ReturnType<typeof vi.fn>;
};

const fakes = vi.hoisted(() => ({
  list: [] as unknown[],
  // Where the fake renderer puts a node on screen (graph coords by default).
  toViewport: (c: { x: number; y: number }) => c,
  // Make the next renderer fail to start (as WebGL context creation can).
  throwOnCreate: false,
}));
const fa2 = vi.hoisted(() => ({ assign: vi.fn() }));

// WebGL is not available in jsdom: stand sigma in with a recorder.
vi.mock("sigma", async () => {
  const { vi: v } = await import("vitest");
  class FakeSigma {
    handlers = new Map<string, Handler>();
    camera = { animate: v.fn(() => Promise.resolve()), reset: v.fn(() => Promise.resolve()) };
    refresh = v.fn();
    kill = v.fn();
    constructor(
      public graph: Graph,
      public container: HTMLElement,
      public options: unknown,
    ) {
      if (fakes.throwOnCreate) throw new Error("Sigma: could not create a WebGL2 context");
      fakes.list.push(this);
    }
    on(event: string, fn: Handler) {
      this.handlers.set(event, fn);
      return this;
    }
    getCamera() {
      return this.camera;
    }
    getDimensions() {
      return { width: 800, height: 600 };
    }
    graphToViewport(c: { x: number; y: number }) {
      return fakes.toViewport(c);
    }
    getNodeDisplayData(id: string) {
      return this.graph.hasNode(id) ? { x: 0.25, y: 0.75 } : undefined;
    }
  }
  return { default: FakeSigma };
});
vi.mock("graphology-layout-forceatlas2", () => ({
  default: { assign: fa2.assign, inferSettings: () => ({}) },
}));

const sigma = () => fakes.list[fakes.list.length - 1] as Fake;
const emit = (event: string, payload?: unknown) => act(() => sigma().handlers.get(event)?.(payload));

beforeEach(() => {
  fakes.list.length = 0;
  fakes.toViewport = (c) => c;
  fakes.throwOnCreate = false;
  fa2.assign.mockClear();
  // No matchMedia in jsdom = wide (side panel); tests that need a phone stub it.
  delete (window as { matchMedia?: unknown }).matchMedia;
});

/** matchMedia stub: `wide` answers the (min-width: 1024px) side-panel query. */
function mockWide(wide: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes("min-width: 1024px") ? wide : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

const searchbox = () => screen.getByRole("searchbox", { name: "Find in the constellation" });

describe("Constellation failures fall back instead of crashing", () => {
  it("the renderer fails to start: onFail, no throw", () => {
    fakes.throwOnCreate = true;
    const onFail = vi.fn();
    render(<Constellation data={constellation} reducedMotion={false} onFail={onFail} />);
    expect(onFail).toHaveBeenCalledWith(expect.any(Error));
  });

  it("the WebGL context is lost: onFail", () => {
    const onFail = vi.fn();
    render(<Constellation data={constellation} reducedMotion={false} onFail={onFail} />);
    expect(onFail).not.toHaveBeenCalled();
    act(() => {
      sigma().container.appendChild(document.createElement("canvas")).dispatchEvent(new Event("webglcontextlost"));
    });
    expect(onFail).toHaveBeenCalledTimes(1);
  });
});

describe("Constellation keyboard focus", () => {
  it("picking a search match moves focus to the opened panel's heading", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    fireEvent.change(searchbox(), { target: { value: "engineer" } });
    const match = within(screen.getByRole("list", { name: "Matches" })).getByRole("button", { name: /ML Engineer/ });
    match.focus();
    fireEvent.click(match);
    expect(screen.getByRole("heading", { name: "ML Engineer" })).toHaveFocus();
  });

  it("Enter in the search moves focus to the panel heading too", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    searchbox().focus();
    fireEvent.change(searchbox(), { target: { value: "py" } });
    fireEvent.keyDown(searchbox(), { key: "Enter" });
    expect(screen.getByRole("heading", { name: "Python" })).toHaveFocus();
  });

  it("a connection in the panel moves focus to the new node's heading", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    emit("clickNode", { node: "role:software-engineer" });
    fireEvent.click(screen.getByRole("button", { name: /Infosys/ }));
    expect(screen.getByRole("heading", { name: "Infosys" })).toHaveFocus();
  });

  it.each([
    ["Esc", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["Close", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["a press outside", () => fireEvent.pointerDown(document.body)],
    ["an empty-canvas click", () => sigma().handlers.get("clickStage")?.(undefined)],
  ])("closing by %s returns focus to the search box", (_how, close) => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    searchbox().focus();
    fireEvent.change(searchbox(), { target: { value: "py" } });
    fireEvent.keyDown(searchbox(), { key: "Enter" });
    expect(screen.getByRole("heading", { name: "Python" })).toHaveFocus();
    act(() => close());
    expect(screen.queryByRole("heading", { name: "Python" })).toBeNull();
    expect(searchbox()).toHaveFocus();
  });

  it("a press on another control outside leaves focus to that control", () => {
    render(
      <>
        <Constellation data={constellation} reducedMotion={false} />
        <button type="button">Elsewhere</button>
      </>,
    );
    emit("clickNode", { node: "skill:python" });
    const other = screen.getByRole("button", { name: "Elsewhere" });
    fireEvent.pointerDown(other);
    other.focus();
    expect(screen.queryByRole("heading", { name: "Python" })).toBeNull();
    expect(other).toHaveFocus();
  });
});

describe("Constellation panel semantics", () => {
  it("below lg the panel is a bottom-sheet dialog named after the node", () => {
    mockWide(false);
    render(<Constellation data={constellation} reducedMotion={false} />);
    emit("clickNode", { node: "skill:python" });
    expect(screen.getByRole("dialog", { name: "Python" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Python" })).toBeNull();
  });

  it("from lg it is a side-panel region", () => {
    mockWide(true);
    render(<Constellation data={constellation} reducedMotion={false} />);
    emit("clickNode", { node: "skill:python" });
    expect(screen.getByRole("region", { name: "Python" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Constellation (graph)", () => {
  it("builds the graph: every node and edge, sized by people, coloured by kind", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    const g = sigma().graph;
    expect(g.order).toBe(constellation.nodes.length);
    expect(g.size).toBe(constellation.edges.length);
    const size = (id: string) => g.getNodeAttribute(id, "size") as number;
    expect(size("role:software-engineer")).toBeGreaterThan(size("role:ml-engineer"));
    expect(size("role:ml-engineer")).toBeGreaterThan(size("skill:sql"));
    expect(g.getNodeAttribute("role:software-engineer", "color")).toBe("#8A1C2B");
  });

  it("lays out with ForceAtlas2 for a fixed number of iterations (settle, then spread), once per graph", () => {
    const { rerender } = render(<Constellation data={constellation} reducedMotion={false} />);
    rerender(<Constellation data={constellation} reducedMotion />);
    expect(fa2.assign).toHaveBeenCalledTimes(2);
    for (const [, opts] of fa2.assign.mock.calls) expect(opts.iterations).toBeGreaterThan(0);
    expect(fa2.assign.mock.calls[1][1].settings.adjustSizes).toBe(true);
  });

  it("labels only the top 25 nodes by people", () => {
    const many: ConstellationResult = {
      ...constellation,
      nodes: Array.from({ length: 30 }, (_, i) => ({
        id: `skill:s${i}`,
        kind: "skill" as const,
        key: `s${i}`,
        name: `Skill ${i}`,
        people: 100 - i,
        href: null,
      })),
      edges: [],
    };
    render(<Constellation data={many} reducedMotion={false} />);
    const g = sigma().graph;
    const labelled = g.filterNodes((_, a) => a.labelled === true);
    expect(labelled).toHaveLength(25);
    expect(labelled).not.toContain("skill:s25");
    expect(labelled).toContain("skill:s24");
  });

  it("draws a top node's label only where it fits: collisions drop the smaller one", () => {
    const labelsShown = () => {
      const s = sigma();
      const vis = s.options.styles.nodes.labelVisibility;
      return s.graph.filterNodes((_id, a) => vis(a, { isHovered: false }) === "visible");
    };
    // Stacked well apart on screen: every top node gets its label.
    let i = 0;
    fakes.toViewport = () => ({ x: 20, y: 20 + (i++ % 7) * 40 });
    render(<Constellation data={{ ...constellation, edges: [] }} reducedMotion={false} />);
    i = 0;
    emit("afterRender");
    expect(labelsShown()).toHaveLength(7);
    // All on one spot: the biggest takes the right side, the next the left, the rest drop.
    fakes.toViewport = () => ({ x: 200, y: 300 });
    emit("afterRender");
    expect(labelsShown()).toEqual(["role:software-engineer", "skill:python"]);
  });

  it("click a node: the side panel shows it and its strongest connections; the camera moves to it", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    emit("clickNode", { node: "role:software-engineer" });
    const panel = screen.getByRole("region", { name: "Software Engineer" });
    const rows = within(within(panel).getByRole("list")).getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Infosys25 seniors",
      "Python20 seniors",
      "DBMS14 seniors",
      "Web Development6 seniors",
    ]);
    expect(within(panel).getByRole("link", { name: "Open role" })).toHaveAttribute("href", "/roles/software-engineer");
    expect(sigma().camera.animate).toHaveBeenCalledWith(
      expect.objectContaining({ x: 0.25, y: 0.75 }),
      expect.objectContaining({ duration: expect.any(Number) }),
    );
    expect(sigma().refresh).toHaveBeenCalled();
  });

  it("reduced motion: the camera jumps instead of animating", () => {
    render(<Constellation data={constellation} reducedMotion />);
    emit("clickNode", { node: "skill:python" });
    expect(sigma().camera.animate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: 0 }));
  });

  it("a connection in the panel focuses that node", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    emit("clickNode", { node: "role:software-engineer" });
    fireEvent.click(screen.getByRole("button", { name: /Infosys/ }));
    expect(screen.getByRole("region", { name: "Infosys" })).toBeInTheDocument();
  });

  it("Esc, a click on empty canvas, or Close dismisses the panel", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    emit("clickNode", { node: "skill:python" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Python" })).toBeNull();

    emit("clickNode", { node: "skill:python" });
    emit("clickStage");
    expect(screen.queryByRole("region", { name: "Python" })).toBeNull();

    emit("clickNode", { node: "skill:python" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Python" })).toBeNull();
  });

  it("search filters the nodes and focuses the chosen one", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    const input = screen.getByRole("searchbox", { name: "Find in the constellation" });
    fireEvent.change(input, { target: { value: "engineer" } });
    const results = screen.getByRole("list", { name: "Matches" });
    expect(within(results).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Software EngineerRole · 40",
      "ML EngineerRole · 12",
    ]);
    fireEvent.click(within(results).getByRole("button", { name: /ML Engineer/ }));
    expect(screen.getByRole("region", { name: "ML Engineer" })).toBeInTheDocument();
    expect(sigma().camera.animate).toHaveBeenCalled();
  });

  it("search: Enter picks the first match", () => {
    render(<Constellation data={constellation} reducedMotion={false} />);
    const input = screen.getByRole("searchbox", { name: "Find in the constellation" });
    fireEvent.change(input, { target: { value: "py" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("region", { name: "Python" })).toBeInTheDocument();
  });

  it("kills the renderer on unmount", () => {
    const { unmount } = render(<Constellation data={constellation} reducedMotion={false} />);
    const s = sigma();
    unmount();
    expect(s.kill).toHaveBeenCalled();
  });
});

describe("kindColor", () => {
  it("light theme uses the exact chart hues", () => {
    expect(["role", "course", "skill", "company", "project_domain"].map((k) => kindColor(k as never, "light"))).toEqual([
      "#8A1C2B",
      "#E4572E",
      "#2F7D79",
      "#6C4AB6",
      "#B7791F",
    ]);
  });
});
