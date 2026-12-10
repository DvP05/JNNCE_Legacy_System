import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    addRoadmapStep: vi.fn(),
    updateRoadmapStep: vi.fn(),
    moveRoadmapStep: vi.fn(),
    deleteRoadmapStep: vi.fn(),
  };
});

import { Roadmap } from "@/components/Roadmap";
import {
  ApiError,
  addRoadmapStep,
  deleteRoadmapStep,
  moveRoadmapStep,
  updateRoadmapStep,
  type RoadmapStep,
} from "@/lib/api";

const step = (id: number, title: string, over: Partial<RoadmapStep> = {}): RoadmapStep => ({
  id,
  title,
  entity_id: null,
  kind: null,
  status: "planned",
  note: null,
  position: id,
  done_at: null,
  ...over,
});

const A = step(1, "Learn SQL");
const B = step(2, "Build a portfolio site");

function Harness({ initial, pending }: { initial: RoadmapStep[]; pending?: boolean }) {
  const [steps, setSteps] = useState(initial);
  return <Roadmap steps={steps} onStepsChange={setSteps} pending={pending} />;
}

const rowOf = (title: string) => screen.getByText(title, { selector: "h4" }).closest("li")!;

describe("Roadmap", () => {
  beforeEach(() => {
    vi.mocked(addRoadmapStep).mockReset();
    vi.mocked(updateRoadmapStep).mockReset();
    vi.mocked(moveRoadmapStep).mockReset();
    vi.mocked(deleteRoadmapStep).mockReset();
  });

  it("shows each step with status, order, note and delete controls", () => {
    render(<Harness initial={[A, B]} />);
    const row = rowOf("Learn SQL");
    for (const s of ["Planned", "Doing", "Done"]) {
      expect(within(row).getByRole("radio", { name: s })).toBeInTheDocument();
    }
    expect(within(row).getByRole("radio", { name: "Planned" })).toBeChecked();
    expect(within(row).getByRole("button", { name: "Move Learn SQL up" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Move Learn SQL down" })).toBeEnabled();
    expect(within(row).getByRole("textbox", { name: "Note for Learn SQL" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Delete Learn SQL" })).toBeInTheDocument();
  });

  it("changes a step's status through PATCH", async () => {
    vi.mocked(updateRoadmapStep).mockResolvedValue({ ...A, status: "doing" });
    render(<Harness initial={[A, B]} />);
    fireEvent.click(within(rowOf("Learn SQL")).getByRole("radio", { name: "Doing" }));
    expect(updateRoadmapStep).toHaveBeenCalledWith(1, { status: "doing" });
    expect(await within(rowOf("Learn SQL")).findByRole("radio", { name: "Doing" })).toBeChecked();
  });

  it("moves a step down and up through the move route", async () => {
    vi.mocked(moveRoadmapStep).mockResolvedValueOnce([
      { ...B, position: 0 },
      { ...A, position: 1 },
    ]);
    render(<Harness initial={[A, B]} />);
    fireEvent.click(screen.getByRole("button", { name: "Move Learn SQL down" }));
    expect(moveRoadmapStep).toHaveBeenCalledWith(1, "down");
    expect(await screen.findByRole("button", { name: "Move Learn SQL up" })).toBeEnabled();
    const titles = screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent);
    expect(titles).toEqual(["Build a portfolio site", "Learn SQL"]);

    vi.mocked(moveRoadmapStep).mockResolvedValueOnce([A, B]);
    fireEvent.click(screen.getByRole("button", { name: "Move Learn SQL up" }));
    expect(moveRoadmapStep).toHaveBeenLastCalledWith(1, "up");
  });

  it("saves the note when the field loses focus", async () => {
    vi.mocked(updateRoadmapStep).mockResolvedValue({ ...A, note: "Week 3" });
    render(<Harness initial={[A]} />);
    const note = within(rowOf("Learn SQL")).getByRole("textbox", { name: "Note for Learn SQL" });
    fireEvent.change(note, { target: { value: "Week 3" } });
    fireEvent.blur(note);
    expect(updateRoadmapStep).toHaveBeenCalledWith(1, { note: "Week 3" });
  });

  it("deletes through InlineConfirm with the step as subject", async () => {
    vi.mocked(deleteRoadmapStep).mockResolvedValue(undefined);
    render(<Harness initial={[A, B]} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Learn SQL" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete Learn SQL" }));
    expect(deleteRoadmapStep).toHaveBeenCalledWith(1);
    await vi.waitFor(() => expect(screen.queryByText("Learn SQL")).toBeNull());
  });

  it("adds your own free-text step", async () => {
    vi.mocked(addRoadmapStep).mockResolvedValue(step(3, "Practise DSA daily"));
    render(<Harness initial={[]} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Add your own step" }), {
      target: { value: "  Practise DSA daily " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add step" }));
    expect(addRoadmapStep).toHaveBeenCalledWith({ title: "Practise DSA daily" });
    expect(await screen.findByText("Practise DSA daily", { selector: "h4" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Add your own step" })).toHaveValue("");
  });

  it("shows the 30-step cap as a single alert", async () => {
    vi.mocked(addRoadmapStep).mockRejectedValue(new ApiError(422, "Your roadmap can hold 30 steps."));
    render(<Harness initial={[A]} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Add your own step" }), {
      target: { value: "One more" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add step" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your roadmap can hold 30 steps.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("keeps the click that blurred an edited note: status, move and a confirmed delete all land", async () => {
    let finishNote!: (v: RoadmapStep) => void;
    vi.mocked(updateRoadmapStep)
      .mockImplementationOnce(() => new Promise((r) => (finishNote = r)))
      .mockResolvedValueOnce({ ...A, note: "Week 3", status: "doing" });
    vi.mocked(moveRoadmapStep).mockResolvedValue([{ ...B, position: 0 }, { ...A, note: "Week 3", status: "doing", position: 1 }]);
    vi.mocked(deleteRoadmapStep).mockResolvedValue(undefined);
    render(<Harness initial={[A, B]} />);
    const row = rowOf("Learn SQL");
    const note = within(row).getByRole("textbox", { name: "Note for Learn SQL" });
    fireEvent.change(note, { target: { value: "Week 3" } });
    fireEvent.blur(note); // the save is now in flight
    const doing = within(row).getByRole("radio", { name: "Doing" });
    const down = within(row).getByRole("button", { name: "Move Learn SQL down" });
    expect(doing).toBeEnabled();
    expect(down).toBeEnabled();
    fireEvent.click(doing);
    fireEvent.click(down);
    fireEvent.click(within(row).getByRole("button", { name: "Delete Learn SQL" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete Learn SQL" }));
    // Queued behind the delete: this step's other controls stop.
    expect(within(row).getByRole("radio", { name: "Planned" })).toBeDisabled();
    finishNote({ ...A, note: "Week 3" });
    await vi.waitFor(() => expect(screen.queryByText("Learn SQL", { selector: "h4" })).toBeNull());
    expect(vi.mocked(updateRoadmapStep).mock.calls).toEqual([
      [1, { note: "Week 3" }],
      [1, { status: "doing" }],
    ]);
    expect(moveRoadmapStep).toHaveBeenCalledWith(1, "down");
    expect(deleteRoadmapStep).toHaveBeenCalledWith(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps text typed while a note save is in flight, and saves it on the next blur", async () => {
    let finishNote!: (v: RoadmapStep) => void;
    vi.mocked(updateRoadmapStep)
      .mockImplementationOnce(() => new Promise((r) => (finishNote = r)))
      .mockResolvedValueOnce({ ...A, note: "Week 3, then 4" });
    render(<Harness initial={[A]} />);
    const note = () => within(rowOf("Learn SQL")).getByRole("textbox", { name: "Note for Learn SQL" });
    fireEvent.change(note(), { target: { value: "Week 3" } });
    fireEvent.blur(note());
    fireEvent.change(note(), { target: { value: "Week 3, then 4" } });
    finishNote({ ...A, note: "Week 3" });
    await vi.waitFor(() => expect(screen.getByText("Note saved for Learn SQL.")).toBeInTheDocument());
    expect(note()).toHaveValue("Week 3, then 4");
    fireEvent.blur(note());
    await vi.waitFor(() => expect(updateRoadmapStep).toHaveBeenLastCalledWith(1, { note: "Week 3, then 4" }));
    await vi.waitFor(() => expect(note()).toHaveValue("Week 3, then 4"));
  });

  it("keeps an earlier job's error when a queued job then succeeds", async () => {
    let failFirst!: (e: unknown) => void;
    vi.mocked(updateRoadmapStep).mockImplementationOnce(() => new Promise((_, rej) => (failFirst = rej)));
    vi.mocked(moveRoadmapStep).mockResolvedValue([{ ...B, position: 0 }, { ...A, position: 1 }]);
    render(<Harness initial={[A, B]} />);
    fireEvent.click(within(rowOf("Learn SQL")).getByRole("radio", { name: "Doing" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Learn SQL down" }));
    failFirst(new ApiError(500, "Server hiccup."));
    await vi.waitFor(() => expect(moveRoadmapStep).toHaveBeenCalled());
    await vi.waitFor(() =>
      expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
        "Build a portfolio site",
        "Learn SQL",
      ]),
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Server hiccup.");
  });

  it("disables only the down button on the last step", () => {
    render(<Harness initial={[A, B]} />);
    const last = rowOf("Build a portfolio site");
    expect(within(last).getByRole("button", { name: "Move Build a portfolio site down" })).toBeDisabled();
    expect(within(last).getByRole("button", { name: "Move Build a portfolio site up" })).toBeEnabled();
  });

  it("gives each status segment a 44px tap target", () => {
    render(<Harness initial={[A]} />);
    const seg = within(rowOf("Learn SQL")).getByText("Doing");
    expect(seg.className).toContain("min-h-11");
  });

  it("keeps focus on the move button after the step moves", async () => {
    vi.mocked(moveRoadmapStep).mockResolvedValue([{ ...B, position: 0 }, { ...A, position: 1 }]);
    render(<Harness initial={[A, B, step(3, "Third")]} />);
    const down = screen.getByRole("button", { name: "Move Learn SQL down" });
    down.focus();
    fireEvent.click(down);
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move Learn SQL down" })),
    );
  });

  it("disables every control while a claim is pending", () => {
    render(<Harness initial={[A, B]} pending />);
    const row = rowOf("Learn SQL");
    expect(within(row).getByRole("radio", { name: "Doing" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Move Learn SQL down" })).toBeDisabled();
    expect(within(row).getByRole("textbox", { name: "Note for Learn SQL" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Delete Learn SQL" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Add your own step" })).toBeDisabled();
  });
});
