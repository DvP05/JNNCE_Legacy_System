import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TwinsPage from "@/app/twins/page";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), search }));

const box = () => screen.getByRole("combobox", { name: "Courses, skills, projects" });
const tags = () => within(screen.getByRole("list", { name: "Your items" })).getAllByRole("listitem").map((li) => li.firstChild?.textContent);

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset().mockResolvedValue([
    { kind: "course", key: "machine-learning", name: "Machine Learning", people: 23, href: null },
  ]);
});
afterEach(() => vi.useRealTimers());

describe("Twins tag input", () => {
  it("suggests courses, skills, project areas and companies; a pick becomes a tag", async () => {
    render(<TwinsPage />);
    fireEvent.change(box(), { target: { value: "mach" } });
    await act(async () => vi.advanceTimersByTime(200));
    await act(async () => {});
    expect(search.mock.calls[0][1].kinds).toEqual(["course", "skill", "project_domain", "company"]);
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(tags()).toEqual(["Machine Learning"]);
    expect(box()).toHaveValue("");
  });

  it("Enter and comma still add whatever was typed", () => {
    render(<TwinsPage />);
    fireEvent.change(box(), { target: { value: "Quantum Basket Weaving" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.change(box(), { target: { value: "DBMS" } });
    fireEvent.keyDown(box(), { key: "," });
    expect(tags()).toEqual(["Quantum Basket Weaving", "DBMS"]);
  });
});
