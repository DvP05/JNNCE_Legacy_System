import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { River } from "@/components/River";
import { RiverTable } from "@/components/RiverTable";
import type { RiverResult } from "@/lib/api";

/** matchMedia stub: `wide` answers the River's (min-width: 768px) query. */
function mockWidth(wide: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes("min-width: 768px") ? wide : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

const base: RiverResult = {
  branch_code: "CSE",
  total_people: 101,
  nodes: [
    { id: "1:Other", stage: 1, label: "Other", people: 96, role_key: null },
    { id: "1:Embedded Systems", stage: 1, label: "Embedded Systems", people: 5, role_key: null },
    { id: "2:Other", stage: 2, label: "Other", people: 70, role_key: null },
    { id: "2:Service", stage: 2, label: "Service", people: 31, role_key: null },
    { id: "3:Other", stage: 3, label: "Other", people: 75, role_key: null },
    { id: "3:Software Engineer", stage: 3, label: "Software Engineer", people: 26, role_key: "software-engineer" },
  ],
  links: [
    { source: "1:Other", target: "2:Other", people: 65 },
    { source: "1:Other", target: "2:Service", people: 31 },
    { source: "1:Embedded Systems", target: "2:Other", people: 5 },
    { source: "2:Other", target: "3:Other", people: 56 },
    { source: "2:Other", target: "3:Software Engineer", people: 14 },
    { source: "2:Service", target: "3:Other", people: 19 },
    { source: "2:Service", target: "3:Software Engineer", people: 12 },
  ],
  hidden_links: 0,
  suppressed: false,
  highlight_role_key: null,
};

/** Stub the chart box's measured CSS width (jsdom has no layout). */
function mockBoxWidth(px: number) {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => px });
}
afterEach(() => {
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

/** 5 nodes per stage with long labels: the crowded case. */
const crowded: RiverResult = (() => {
  const names = [
    ["Machine Learning Systems", "Product company", "Software Engineer"],
    ["Embedded Systems", "Service", "Data Scientist"],
    ["Web Development", "Startup", "Machine Learning Engineer"],
    ["Internet of Things", "Unlisted company", "Higher studies"],
    ["Cloud Computing", "No internship", "Other paths"],
  ];
  const nodes: RiverResult["nodes"] = [];
  const links: RiverResult["links"] = [];
  for (const stage of [1, 2, 3] as const)
    names.forEach((row, i) =>
      nodes.push({ id: `${stage}:${row[stage - 1]}`, stage, label: row[stage - 1], people: 40 - i * 8, role_key: null }),
    );
  names.forEach((row, i) => {
    links.push({ source: `1:${row[0]}`, target: `2:${row[1]}`, people: 40 - i * 8 });
    links.push({ source: `2:${row[1]}`, target: `3:${row[2]}`, people: 40 - i * 8 });
  });
  return { ...base, nodes, links, total_people: 120 };
})();

/** n nodes per stage, one straight path per row, people 5n..5 (all ≥ K). */
function wide(n: number): RiverResult {
  const nodes: RiverResult["nodes"] = [];
  const links: RiverResult["links"] = [];
  for (let i = 0; i < n; i++) {
    const p = 5 * (n - i);
    for (const stage of [1, 2, 3] as const)
      nodes.push({ id: `${stage}:N${i}`, stage, label: `Path ${stage}-${i}`, people: p, role_key: null });
    links.push({ source: `1:N${i}`, target: `2:N${i}`, people: p });
    links.push({ source: `2:N${i}`, target: `3:N${i}`, people: p });
  }
  return { ...base, nodes, links, total_people: (5 * n * (n + 1)) / 2 };
}

type Rect = { x: number; y: number; w: number; h: number };
const hitRects = (c: HTMLElement): Rect[] =>
  Array.from(c.querySelectorAll("rect[data-hit]")).map((r) => ({
    x: Number(r.getAttribute("x")),
    y: Number(r.getAttribute("y")),
    w: Number(r.getAttribute("width")),
    h: Number(r.getAttribute("height")),
  }));
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
const labelBoxes = (c: HTMLElement) =>
  Array.from(c.querySelectorAll("text[data-label-box]")).map((t) => {
    const [left, right, y] = t.getAttribute("data-label-box")!.split(" ").map(Number);
    return { left, right, y, size: Number(t.getAttribute("font-size")) };
  });

const links = (c: HTMLElement) => Array.from(c.querySelectorAll<SVGPathElement>("path[data-link]"));
const highlighted = (c: HTMLElement) => links(c).filter((p) => p.classList.contains("river-link-highlight"));

describe("River", () => {
  beforeEach(() => mockWidth(true));

  it("renders one path per link", () => {
    const { container } = render(<River data={base} />);
    expect(links(container)).toHaveLength(7);
  });

  it("draws nothing highlighted without a role", () => {
    const { container } = render(<River data={base} />);
    expect(highlighted(container)).toHaveLength(0);
    for (const p of links(container)) expect(p.getAttribute("stroke-opacity")).toBe("0.35");
  });

  it("highlights the links into the highlighted role's node", () => {
    const { container } = render(
      <River data={{ ...base, highlight_role_key: "software-engineer" }} roleName="Software Engineer" />,
    );
    const hl = highlighted(container);
    expect(hl.map((p) => p.dataset.link).sort()).toEqual([
      "2:Other->3:Software Engineer",
      "2:Service->3:Software Engineer",
    ]);
    for (const p of hl) expect(p.getAttribute("stroke-opacity")).toBe("0.8");
    expect(screen.queryByText(/isn.t drawn on its own/)).not.toBeInTheDocument();
  });

  it("says so when the highlighted role is folded away", () => {
    const { container } = render(
      <River data={{ ...base, highlight_role_key: "ml-engineer" }} roleName="ML Engineer" />,
    );
    expect(highlighted(container)).toHaveLength(0);
    expect(
      screen.getByText(
        "ML Engineer isn't drawn on its own: its flows are grouped under “Other” or are too small to show.",
      ),
    ).toBeInTheDocument();
  });

  it("nodes are focusable buttons; focus highlights their links and shows a tooltip", () => {
    const { container } = render(<River data={base} />);
    const node = screen.getByRole("button", { name: "Service: 31 seniors" });
    expect(node).toHaveAttribute("tabindex", "0");
    expect(screen.getAllByRole("button", { name: /: \d+ seniors$/ })).toHaveLength(6);

    fireEvent.focus(node);
    expect(highlighted(container).map((p) => p.dataset.link).sort()).toEqual([
      "1:Other->2:Service",
      "2:Service->3:Other",
      "2:Service->3:Software Engineer",
    ]);
    const tip = screen.getByTestId("river-tooltip");
    expect(within(tip).getByText("Service")).toBeInTheDocument();
    expect(within(tip).getByText("31 seniors")).toBeInTheDocument();

    fireEvent.blur(node);
    expect(highlighted(container)).toHaveLength(0);
    expect(screen.queryByTestId("river-tooltip")).not.toBeInTheDocument();
  });

  it("a node button holds no visible text, so a truncated label can't contradict its name", () => {
    render(<River data={base} />);
    for (const node of screen.getAllByRole("button", { name: /: \d+ seniors$/ })) {
      expect(node.querySelector("text")).toBeNull();
    }
    expect(screen.getAllByText("Service").length).toBeGreaterThan(0); // the label is still drawn beside it
  });

  it("hovering a node highlights its links", () => {
    const { container } = render(<River data={base} />);
    fireEvent.mouseEnter(screen.getByRole("button", { name: "Embedded Systems: 5 seniors" }));
    expect(highlighted(container).map((p) => p.dataset.link)).toEqual(["1:Embedded Systems->2:Other"]);
  });

  it("lays out horizontally at ≥768px", () => {
    const { container } = render(<River data={base} />);
    const svg = container.querySelector("svg[data-orientation]")!;
    expect(svg.getAttribute("data-orientation")).toBe("horizontal");
  });

  it("stacks stages top to bottom under 768px", () => {
    mockWidth(false);
    const { container } = render(<River data={base} />);
    const svg = container.querySelector("svg[data-orientation]")!;
    expect(svg.getAttribute("data-orientation")).toBe("vertical");
    const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(h).toBeGreaterThan(w);
    // stage rows go down the page: every stage-2 node sits below every stage-1 node
    const y = (name: string) => Number(screen.getByRole("button", { name }).getAttribute("data-y"));
    expect(y("Service: 31 seniors")).toBeGreaterThan(y("Embedded Systems: 5 seniors"));
    expect(y("Software Engineer: 26 seniors")).toBeGreaterThan(y("Service: 31 seniors"));
  });

  it("keeps the table for screen readers and shows it on toggle", () => {
    render(<River data={base} />);
    const toggle = screen.getByRole("button", { name: "View as table" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const table = screen.getByRole("table");
    expect(table.closest("[data-river-table]")).toHaveClass("sr-only");

    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Hide table" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("table").closest("[data-river-table]")).not.toHaveClass("sr-only");
  });

  it("footnotes hidden flows only when there are some", () => {
    const { rerender } = render(<River data={base} />);
    expect(screen.queryByText(/hidden to protect privacy/)).not.toBeInTheDocument();
    rerender(<River data={{ ...base, hidden_links: 3 }} />);
    expect(screen.getByText("3 smaller flows hidden to protect privacy")).toBeInTheDocument();
    rerender(<River data={{ ...base, hidden_links: 1 }} />);
    expect(screen.getByText("1 smaller flow hidden to protect privacy")).toBeInTheDocument();
  });

  it("shows the suppressed notice instead of a chart", () => {
    const { container } = render(
      <River data={{ ...base, suppressed: true, total_people: null, nodes: [], links: [] }} />,
    );
    expect(screen.getByText("Patterns held back.")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("River sizing (CSS px)", () => {
  // phone content box ≈ 325px; 768px viewport ≈ 680px; 1280px ≈ 1100px
  const cases = [
    ["375px phone", false, 325],
    ["768px tablet", true, 680],
    ["1280px desktop", true, 1100],
  ] as const;

  for (const [name, wide, px] of cases) {
    for (const [dname, data] of [["seed-like", base], ["crowded", crowded]] as const) {
      it(`${name}, ${dname}: drawn 1:1, ≥44px non-overlapping targets, ≥12px labels`, () => {
        mockWidth(wide);
        mockBoxWidth(px);
        const { container } = render(<River data={data} />);
        const svg = container.querySelector("svg[data-orientation]")!;
        expect(svg.getAttribute("viewBox")!.split(" ")[2]).toBe(String(px));
        expect(svg.getAttribute("width")).toBe(String(px));

        const hits = hitRects(container);
        expect(hits).toHaveLength(data.nodes.length);
        for (const r of hits) {
          expect(r.w).toBeGreaterThanOrEqual(44);
          expect(r.h).toBeGreaterThanOrEqual(44);
          expect(r.x).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w).toBeLessThanOrEqual(px);
        }
        for (let i = 0; i < hits.length; i++)
          for (let j = i + 1; j < hits.length; j++) expect(overlaps(hits[i], hits[j])).toBe(false);

        const labels = labelBoxes(container);
        expect(labels).toHaveLength(data.nodes.length);
        for (const l of labels) {
          expect(l.size).toBeGreaterThanOrEqual(12);
          expect(l.left).toBeGreaterThanOrEqual(0);
          expect(l.right).toBeLessThanOrEqual(px);
        }
        // no two label boxes overlap (same line band = within 16px vertically)
        for (let i = 0; i < labels.length; i++)
          for (let j = i + 1; j < labels.length; j++) {
            const [a, b] = [labels[i], labels[j]];
            const sameBand = Math.abs(a.y - b.y) < 16;
            const xOverlap = a.left < b.right && b.left < a.right;
            expect(sameBand && xOverlap).toBe(false);
          }
      });
    }
  }
});

describe("River at high node counts", () => {
  const check = (container: HTMLElement, svgW: number) => {
    const hits = hitRects(container);
    for (const r of hits) {
      expect(r.w).toBeGreaterThanOrEqual(44);
      expect(r.h).toBeGreaterThanOrEqual(44);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(svgW + 0.01);
    }
    for (let i = 0; i < hits.length; i++)
      for (let j = i + 1; j < hits.length; j++) expect(overlaps(hits[i], hits[j])).toBe(false);
  };

  it("10 per stage at a 325px phone: targets stay 44px; the chart (not the page) scrolls", () => {
    mockWidth(false);
    mockBoxWidth(325);
    const { container } = render(<River data={wide(10)} />);
    const svg = container.querySelector("svg[data-orientation]")!;
    expect(svg.getAttribute("data-orientation")).toBe("vertical");
    const svgW = Number(svg.getAttribute("width"));
    expect(svgW).toBeGreaterThan(325);
    expect(svg.parentElement).toHaveClass("overflow-x-auto");
    check(container, svgW);
  });

  it("18 per stage at 1100px: the chart grows taller, never wider", () => {
    mockWidth(true);
    mockBoxWidth(1100);
    const { container } = render(<River data={wide(18)} />);
    const svg = container.querySelector("svg[data-orientation]")!;
    expect(svg.getAttribute("width")).toBe("1100");
    expect(Number(svg.getAttribute("height"))).toBeGreaterThan(17 * 44);
    check(container, 1100);
  });
});

describe("River keyboard", () => {
  beforeEach(() => mockWidth(true));

  it("Enter pins the highlight and tooltip; Esc dismisses", () => {
    const { container } = render(<River data={base} />);
    const node = screen.getByRole("button", { name: "Service: 31 seniors" });
    fireEvent.focus(node);
    fireEvent.keyDown(node, { key: "Enter" });
    expect(node).toHaveAttribute("aria-pressed", "true");
    fireEvent.blur(node); // pinned: survives losing focus
    expect(screen.getByTestId("river-tooltip")).toBeInTheDocument();
    expect(highlighted(container)).toHaveLength(3);

    fireEvent.keyDown(node, { key: "Escape" });
    expect(screen.queryByTestId("river-tooltip")).not.toBeInTheDocument();
    expect(highlighted(container)).toHaveLength(0);
    expect(node).toHaveAttribute("aria-pressed", "false");
  });

  it("Space toggles; a second activation dismisses", () => {
    render(<River data={base} />);
    const node = screen.getByRole("button", { name: "Other: 96 seniors" });
    fireEvent.keyDown(node, { key: " " });
    expect(node).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("river-tooltip")).toBeInTheDocument();
    fireEvent.keyDown(node, { key: " " });
    expect(node).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("river-tooltip")).not.toBeInTheDocument();
  });

  it("Esc anywhere dismisses a pinned node; so does a click outside the River", () => {
    render(
      <div>
        <button type="button">elsewhere</button>
        <River data={base} />
      </div>,
    );
    const node = screen.getByRole("button", { name: "Service: 31 seniors" });
    fireEvent.click(node);
    expect(screen.getByTestId("river-tooltip")).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("river-tooltip")).not.toBeInTheDocument();

    fireEvent.click(node);
    expect(screen.getByTestId("river-tooltip")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("button", { name: "elsewhere" }));
    expect(screen.queryByTestId("river-tooltip")).not.toBeInTheDocument();
    expect(node).toHaveAttribute("aria-pressed", "false");
  });

  it("a tap (click) pins; tapping again dismisses", () => {
    render(<River data={base} />);
    const node = screen.getByRole("button", { name: "Software Engineer: 26 seniors" });
    fireEvent.click(node);
    expect(screen.getByTestId("river-tooltip")).toBeInTheDocument();
    fireEvent.click(node);
    expect(screen.queryByTestId("river-tooltip")).not.toBeInTheDocument();
  });
});

describe("RiverTable", () => {
  it("lists every link with stage names, labels and people", () => {
    render(<RiverTable data={base} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(7);
    expect(within(rows[1]).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "Project area: Other",
      "First internship: Service",
      "31",
    ]);
  });
});
