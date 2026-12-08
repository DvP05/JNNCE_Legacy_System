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
