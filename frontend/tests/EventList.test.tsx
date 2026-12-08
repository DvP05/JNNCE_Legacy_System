import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EventList } from "@/components/EventList";
import type { EventOut } from "@/lib/api";

const ev = (o: Partial<EventOut>): EventOut => ({
  id: 1,
  kind: "course",
  name: "Operating Systems",
  org_name: null,
  title: null,
  semester: 5,
  start_date: null,
  end_date: null,
  skills: [],
  channel: null,
  verification: "self_reported",
  ...o,
});

function setup(events: EventOut[], busy = false) {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  render(<EventList events={events} busy={busy} onEdit={onEdit} onDelete={onDelete} />);
  return { onEdit, onDelete };
}

describe("EventList", () => {
  it("says the timeline is empty when there are no events", () => {
    setup([]);
    expect(
      screen.getByText(
        "Nothing on your timeline yet. Add your first course, project or outcome below.",
      ),
    ).toBeInTheDocument();
  });

  it("groups by semester, then no semester, then outcomes", () => {
    setup([
      ev({ id: 1, semester: 5, name: "OS" }),
      ev({ id: 2, kind: "job", semester: null, name: "SDE", org_name: "Acme" }),
      ev({ id: 3, semester: null, name: "Loose" }),
      ev({ id: 4, semester: 3, name: "DSA" }),
    ]);
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Semester 3", "Semester 5", "No semester", "Outcomes"]);
  });

  it("shows a summary line with kind, company, channel and skills", () => {
    setup([
      ev({ id: 2, kind: "job", semester: null, name: "SDE", org_name: "Acme", channel: "ppo" }),
      ev({ id: 3, kind: "project", name: "Web", skills: ["React", "SQL"] }),
    ]);
    expect(screen.getByText("Job · Acme · PPO from internship")).toBeInTheDocument();
    expect(screen.getByText("Project · React, SQL")).toBeInTheDocument();
  });

  it("Edit hands the event to onEdit", () => {
    const e = ev({ id: 7, name: "OS" });
    const { onEdit } = setup([e]);
    fireEvent.click(screen.getByRole("button", { name: "Edit OS" }));
    expect(onEdit).toHaveBeenCalledWith(e);
  });

  it("Delete asks for an inline confirm before deleting", () => {
    const { onDelete } = setup([ev({ id: 9, name: "OS" })]);
    fireEvent.click(screen.getByRole("button", { name: "Delete OS" }));
    expect(onDelete).not.toHaveBeenCalled();
    const confirm = screen.getByRole("button", { name: "Confirm delete OS" });
    expect(confirm).toHaveTextContent("Confirm delete");
    expect(confirm).toHaveFocus();
    fireEvent.click(confirm);
    expect(onDelete).toHaveBeenCalledWith(9);
  });

  it("Cancel backs out of the confirm without deleting", () => {
    const { onDelete } = setup([ev({ id: 9, name: "OS" })]);
    fireEvent.click(screen.getByRole("button", { name: "Delete OS" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel deleting OS" }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete OS" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm delete OS" })).toBeNull();
  });

  it("only one row is in confirm state at a time", () => {
    setup([ev({ id: 1, name: "OS" }), ev({ id: 2, name: "DSA" })]);
    fireEvent.click(screen.getByRole("button", { name: "Delete OS" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete DSA" }));
    expect(screen.getByRole("button", { name: "Delete OS" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm delete DSA" })).toBeInTheDocument();
  });

  it("disables row actions while busy", () => {
    setup([ev({ id: 1, name: "OS" })], true);
    expect(screen.getByRole("button", { name: "Edit OS" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete OS" })).toBeDisabled();
  });
});
