import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MeSectionNav, ME_SECTIONS } from "@/components/MeSectionNav";

describe("MeSectionNav", () => {
  it("lists the five /me sections in order as in-page links", () => {
    render(<MeSectionNav sections={ME_SECTIONS} />);
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Profile",
      "Timeline",
      "Trust",
      "Explainers",
      "Your data",
    ]);
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "#profile",
      "#timeline",
      "#trust",
      "#explainers",
      "#data",
    ]);
  });

  it("renders only the sections it is given", () => {
    render(<MeSectionNav sections={ME_SECTIONS.filter((s) => s.id !== "explainers")} />);
    expect(screen.queryByRole("link", { name: "Explainers" })).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });
});
