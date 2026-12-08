import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchBox } from "@/components/SearchBox";
import { SearchResults } from "@/components/SearchResults";
import type { SearchHit } from "@/lib/api";
import { hitHref, nodeFromHash, peopleLabel } from "@/lib/search";

const search = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), search }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/roles" }));

const ML: SearchHit = { kind: "course", key: "machine-learning", name: "Machine Learning", people: 23, href: null };
const MLE: SearchHit = { kind: "role", key: "ml-engineer", name: "ML Engineer", people: 11, href: "/roles/ml-engineer" };
const PY: SearchHit = { kind: "skill", key: "python", name: "Python", people: 38, href: null };
const DS: SearchHit = { kind: "role", key: "data-scientist", name: "Data Scientist", people: null, href: "/roles/data-scientist" };

const box = () => screen.getByRole("combobox", { name: "Search" });
async function typeAndSettle(v: string) {
  fireEvent.change(box(), { target: { value: v } });
  await act(async () => {
    vi.advanceTimersByTime(200);
  });
  await act(async () => {});
}

describe("search helpers", () => {
  it("hitHref: a role's own href, everything else its constellation node", () => {
    expect(hitHref(MLE)).toBe("/roles/ml-engineer");
    expect(hitHref(ML)).toBe("/explore#node=course:machine-learning");
  });
  it("peopleLabel: counts, or 'fewer than 5' when the API holds it back", () => {
    expect(peopleLabel(23)).toBe("23 seniors");
    expect(peopleLabel(null)).toBe("fewer than 5");
  });
  it("nodeFromHash reads #node=<kind>:<key>", () => {
    expect(nodeFromHash("#node=course:machine-learning")).toBe("course:machine-learning");
    expect(nodeFromHash("#node=skill%3Ac%2B%2B")).toBe("skill:c++");
    expect(nodeFromHash("#other")).toBeNull();
    expect(nodeFromHash("")).toBeNull();
    expect(nodeFromHash("#node=%E0%A4%A")).toBeNull();
  });
});

describe("SearchBox (header)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    search.mockReset();
    push.mockReset();
    search.mockResolvedValue([ML, MLE]);
  });
  afterEach(() => vi.useRealTimers());

  it("is a labelled combobox inside a search landmark", () => {
    render(<SearchBox />);
    expect(screen.getByRole("search")).toContainElement(box());
  });

  it("Enter without a chosen suggestion opens the results page", async () => {
    render(<SearchBox />);
    await typeAndSettle("mach");
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.submit(box().closest("form")!);
    expect(push).toHaveBeenCalledWith("/search?q=mach");
  });

  it("does not submit fewer than 2 characters", () => {
    render(<SearchBox />);
    fireEvent.change(box(), { target: { value: "m" } });
    fireEvent.submit(box().closest("form")!);
    expect(push).not.toHaveBeenCalled();
  });

  it("choosing a role goes to its page; anything else to its constellation node", async () => {
    render(<SearchBox />);
    await typeAndSettle("ml");
    fireEvent.click(screen.getByRole("option", { name: /ML Engineer/ }));
    expect(push).toHaveBeenLastCalledWith("/roles/ml-engineer");
    await typeAndSettle("mach");
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(push).toHaveBeenLastCalledWith("/explore#node=course:machine-learning");
  });

  it("on small screens a Search button reveals the box and Escape hides it again", async () => {
    render(<SearchBox />);
    const toggle = screen.getByRole("button", { name: "Open search" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(box()).toHaveFocus();
    fireEvent.keyDown(box(), { key: "Escape" }); // nothing listed: closes the row
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });
});

describe("SearchResults (grouped page)", () => {
  it("groups hits by kind in a fixed order and links each one", () => {
    render(<SearchResults q="ma" hits={[PY, ML, MLE, DS]} />);
    const regions = screen.getAllByRole("region");
    expect(regions.map((r) => r.getAttribute("aria-label") ?? within(r).getByRole("heading").textContent)).toEqual([
      "Roles",
      "Courses",
      "Skills",
    ]);
    const roles = within(regions[0]);
    expect(roles.getByRole("link", { name: /ML Engineer/ })).toHaveAttribute("href", "/roles/ml-engineer");
    expect(roles.getByRole("link", { name: /Data Scientist/ })).toHaveTextContent("fewer than 5");
    expect(within(regions[1]).getByRole("link", { name: /Machine Learning/ })).toHaveAttribute(
      "href",
      "/explore#node=course:machine-learning",
    );
    expect(within(regions[2]).getByRole("link", { name: /Python/ })).toHaveTextContent("38 seniors");
  });

  it("says so, with a way on, when nothing matches", () => {
    render(<SearchResults q="zzz" hits={[]} />);
    expect(screen.getByRole("heading", { name: /Nothing matches/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse roles" })).toHaveAttribute("href", "/roles");
  });
});
