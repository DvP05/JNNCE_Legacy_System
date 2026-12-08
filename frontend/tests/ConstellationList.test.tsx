import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { ConstellationList } from "@/components/ConstellationList";
import { ConstellationPanel } from "@/components/ConstellationPanel";
import { connectionsOf, groupByKind, hiddenNote, topLabelled } from "@/lib/constellation";
import { constellation } from "./fixtures/constellation";

describe("constellation helpers", () => {
  it("connectionsOf: the node's neighbours, most shared first, with the API's counts", () => {
    const rows = connectionsOf(constellation, "role:software-engineer");
    expect(rows.map((r) => [r.node.name, r.people])).toEqual([
      ["Infosys", 25],
      ["Python", 20],
      ["DBMS", 14],
      ["Web Development", 6],
    ]);
  });

  it("groupByKind: kinds in a fixed order, people desc inside each", () => {
    const groups = groupByKind(constellation.nodes);
    expect(groups.map(([k]) => k)).toEqual(["role", "course", "skill", "company", "project_domain"]);
    expect(groups[0][1].map((n) => n.name)).toEqual(["Software Engineer", "ML Engineer"]);
  });

  it("topLabelled: the N nodes with most people", () => {
    expect([...topLabelled(constellation.nodes, 2)].sort()).toEqual(["role:software-engineer", "skill:python"]);
  });

  it("hiddenNote matches the River's wording", () => {
    expect(hiddenNote(407)).toBe("407 smaller connections hidden to protect privacy");
    expect(hiddenNote(1)).toBe("1 smaller connection hidden to protect privacy");
    expect(hiddenNote(0)).toBeNull();
  });
});

describe("ConstellationList", () => {
  it("groups nodes by kind under headings, with people counts", () => {
    render(<ConstellationList data={constellation} />);
    const roles = screen.getByRole("region", { name: "Roles" });
    expect(within(roles).getByText("Software Engineer")).toBeInTheDocument();
    expect(within(roles).getByText("ML Engineer")).toBeInTheDocument();
    expect(within(roles).queryByRole("heading", { name: "Python" })).toBeNull();
    for (const name of ["Courses", "Skills", "Companies", "Project areas"]) {
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    }
    expect(within(roles).getByText("40 seniors")).toBeInTheDocument();
  });

  it("shows each node's connections with their counts, strongest first", () => {
    render(<ConstellationList data={constellation} />);
    const item = screen.getByTestId("constellation-item-role:software-engineer");
    const rows = within(item).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Infosys25",
      "Python20",
      "DBMS14",
      "Web Development6",
    ]);
  });

  it("links roles to their page with the API's href", () => {
    render(<ConstellationList data={constellation} />);
    const item = screen.getByTestId("constellation-item-role:ml-engineer");
    expect(within(item).getByRole("link", { name: /Open role/ })).toHaveAttribute("href", "/roles/ml-engineer");
    const skill = screen.getByTestId("constellation-item-skill:sql");
    expect(within(skill).queryByRole("link", { name: /Open role/ })).toBeNull();
  });

  it("focuses the entry named by focusId (from #node=)", () => {
    const { rerender } = render(<ConstellationList data={constellation} focusId="skill:sql" />);
    expect(screen.getByTestId("constellation-item-skill:sql")).toHaveFocus();
    rerender(<ConstellationList data={constellation} focusId="course:dbms" />);
    expect(screen.getByTestId("constellation-item-course:dbms")).toHaveFocus();
    rerender(<ConstellationList data={constellation} focusId="course:not-here" />);
    expect(screen.getByTestId("constellation-item-course:dbms")).toHaveFocus();
  });
});

describe("ConstellationPanel", () => {
  const node = constellation.nodes[0];
  const connections = connectionsOf(constellation, node.id);

  it("shows name, kind, people and the strongest connections sorted by people", () => {
    render(<ConstellationPanel node={node} connections={connections} onSelect={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("heading", { name: "Software Engineer" })).toBeInTheDocument();
    expect(screen.getByText("Role")).toBeInTheDocument();
    expect(screen.getByText("40 seniors")).toBeInTheDocument();
    expect(screen.getByText("Seniors here also had:")).toBeInTheDocument();
    const buttons = within(screen.getByRole("list")).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Infosys25 seniors",
      "Python20 seniors",
      "DBMS14 seniors",
      "Web Development6 seniors",
    ]);
  });

  it("'Open role' uses the node's href; other kinds have none", () => {
    const { rerender } = render(
      <ConstellationPanel node={node} connections={connections} onSelect={() => {}} onClose={() => {}} />,
    );
    expect(screen.getByRole("link", { name: "Open role" })).toHaveAttribute("href", "/roles/software-engineer");
    const python = constellation.nodes[1];
    rerender(
      <ConstellationPanel
        node={python}
        connections={connectionsOf(constellation, python.id)}
        onSelect={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByRole("link", { name: "Open role" })).toBeNull();
  });

  it("a connection selects that node; Close closes", () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<ConstellationPanel node={node} connections={connections} onSelect={onSelect} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: /Python/ }));
    expect(onSelect).toHaveBeenCalledWith("skill:python");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});
