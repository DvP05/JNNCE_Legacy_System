import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autocomplete } from "@/components/Autocomplete";
import type { SearchHit } from "@/lib/api";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), search }));

const ML: SearchHit = { kind: "course", key: "machine-learning", name: "Machine Learning", people: 23, href: null };
const MLE: SearchHit = { kind: "role", key: "ml-engineer", name: "ML Engineer", people: null, href: "/roles/ml-engineer" };

function Harness(props: { onSelect?: (h: SearchHit) => void; onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void }) {
  const [value, setValue] = useState("");
  return (
    <Autocomplete
      label="Course"
      kinds={["course", "role"]}
      value={value}
      onValueChange={setValue}
      onSelect={props.onSelect ?? (() => {})}
      onKeyDown={props.onKeyDown}
    />
  );
}

const input = () => screen.getByRole("combobox", { name: "Course" });
const type = (v: string) => fireEvent.change(input(), { target: { value: v } });
/** Run the debounce, then let the (mocked) request resolve. */
async function settle(ms = 200) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await act(async () => {});
}

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset();
  search.mockResolvedValue([ML, MLE]);
});
afterEach(() => vi.useRealTimers());

describe("Autocomplete", () => {
  it("is a collapsed combobox at rest", () => {
    render(<Harness />);
    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(input()).toHaveAttribute("aria-autocomplete", "list");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("never requests for fewer than 2 characters", async () => {
    render(<Harness />);
    type("m");
    await settle(1000);
    type(" m ");
    await settle(1000);
    expect(search).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("debounces 200 ms and requests once for the latest text, with the kinds", async () => {
    render(<Harness />);
    type("ma");
    await act(async () => vi.advanceTimersByTime(100));
    type("mac");
    await act(async () => vi.advanceTimersByTime(100));
    type("mach");
    await act(async () => vi.advanceTimersByTime(199));
    expect(search).not.toHaveBeenCalled();
    await settle(1);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][0]).toBe("mach");
    expect(search.mock.calls[0][1]).toMatchObject({ kinds: ["course", "role"] });
  });

  it("lists hits as options with kind and people; null people read 'fewer than 5'", async () => {
    render(<Harness />);
    type("mach");
    await settle();
    expect(input()).toHaveAttribute("aria-expanded", "true");
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("Machine Learning");
    expect(options[0]).toHaveTextContent("Course · 23 seniors");
    expect(options[1]).toHaveTextContent("Role · fewer than 5");
    // The matched part is a React element, not injected HTML.
    expect(options[0].querySelector("mark")).toHaveTextContent("Mach");
  });

  it("arrow keys move the active option via aria-activedescendant; Enter selects it", async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    type("mach");
    await settle();
    expect(input()).not.toHaveAttribute("aria-activedescendant");
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    const [first, second] = screen.getAllByRole("option");
    expect(input()).toHaveAttribute("aria-activedescendant", first.id);
    expect(first).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(input()).toHaveAttribute("aria-activedescendant", second.id);
    fireEvent.keyDown(input(), { key: "ArrowDown" }); // wraps
    expect(input()).toHaveAttribute("aria-activedescendant", first.id);
    fireEvent.keyDown(input(), { key: "ArrowUp" }); // wraps back
    expect(input()).toHaveAttribute("aria-activedescendant", second.id);
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith(MLE);
    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("Escape closes the list and keeps the text", async () => {
    render(<Harness />);
    type("mach");
    await settle();
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(input()).toHaveValue("mach");
  });

  it("clicking an option selects it", async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    type("mach");
    await settle();
    fireEvent.click(screen.getByRole("option", { name: /Machine Learning/ }));
    expect(onSelect).toHaveBeenCalledWith(ML);
  });

  it("Enter with no active option is passed on (free text stays allowed)", async () => {
    const onKeyDown = vi.fn();
    const onSelect = vi.fn();
    render(<Harness onKeyDown={onKeyDown} onSelect={onSelect} />);
    type("mach");
    await settle();
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
    expect(onKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: "Enter" }));
  });

  it("an out-of-order response never overwrites a newer one", async () => {
    let resolveOld!: (v: SearchHit[]) => void;
    search.mockImplementationOnce(() => new Promise((r) => (resolveOld = r)));
    search.mockImplementationOnce(() => Promise.resolve([MLE]));
    render(<Harness />);
    type("ma");
    await settle();
    type("ml e");
    await settle();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringContaining("ML Engineer")]);
    await act(async () => resolveOld([ML]));
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option")).toHaveTextContent("ML Engineer");
    // The older request was also aborted.
    expect((search.mock.calls[0][1].signal as AbortSignal).aborted).toBe(true);
  });

  it("clearing the text below 2 characters closes the list", async () => {
    render(<Harness />);
    type("mach");
    await settle();
    type("m");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(input()).toHaveAttribute("aria-expanded", "false");
  });

  it("a failed request shows nothing rather than an error", async () => {
    search.mockRejectedValueOnce(new Error("offline"));
    render(<Harness />);
    type("mach");
    await settle();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("keeps the previous results open while typing, until the new answer lands", async () => {
    render(<Harness />);
    type("mach");
    await settle();
    expect(screen.getAllByRole("option")).toHaveLength(2);
    search.mockResolvedValueOnce([MLE]);
    type("machi");
    // before the debounce fires and after: still open with the old list
    expect(input()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("option")).toHaveLength(2);
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(input()).toHaveAttribute("aria-expanded", "true");
    await act(async () => {});
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(input()).toHaveAttribute("aria-expanded", "true");
  });

  it("typing no longer lets Enter pick an option of the previous results", async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    type("mach");
    await settle();
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    type("machi");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("ArrowDown on a closed list reopens only results for the current text", async () => {
    render(<Harness />);
    type("mach");
    await settle();
    fireEvent.keyDown(input(), { key: "Escape" });
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(input()).toHaveAttribute("aria-expanded", "true"); // same text: reopens

    fireEvent.keyDown(input(), { key: "Escape" });
    search.mockImplementationOnce(() => new Promise(() => {})); // the new answer hasn't landed
    type("machi");
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(input()).toHaveAttribute("aria-expanded", "false"); // old hits are for "mach"
  });

  it("a rejected request clears the earlier status text", async () => {
    const { container } = render(<Harness />);
    const live = () => container.querySelector("[aria-live]")!.textContent;
    type("mach");
    await settle();
    expect(live()).toMatch(/2 suggestions/);
    search.mockRejectedValueOnce(new Error("offline"));
    type("machi");
    await settle();
    expect(live()).toBe("");
    expect(input()).toHaveAttribute("aria-expanded", "false");
  });
});
