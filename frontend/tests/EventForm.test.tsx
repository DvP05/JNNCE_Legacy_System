import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EventForm } from "@/components/EventForm";
import { EMPTY_FORM, type FormState } from "@/lib/timeline";

function setup(
  over: Partial<FormState> = {},
  props: Partial<Parameters<typeof EventForm>[0]> = {},
) {
  const handlers = { onChange: vi.fn(), onSubmit: vi.fn(), onCancel: vi.fn() };
  render(
    <EventForm
      value={{ ...EMPTY_FORM, ...over }}
      editing={false}
      busy={false}
      error={null}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("EventForm", () => {
  it("adds by default: legend, Name, Semester, no Company, no Cancel", () => {
    setup();
    expect(screen.getByRole("group", { name: "Add to your timeline" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Semester")).toBeInTheDocument();
    expect(screen.queryByLabelText("Company")).toBeNull();
    expect(screen.getByRole("button", { name: "Add to timeline" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel edit" })).toBeNull();
  });

  it("job shows Role, Company and channel, hides Semester", () => {
    setup({ kind: "job" });
    expect(screen.getByLabelText("Role")).toBeInTheDocument();
    expect(screen.getByLabelText("Company")).toBeRequired();
    expect(screen.getByLabelText("How you got in")).toBeInTheDocument();
    expect(screen.queryByLabelText("Semester")).toBeNull();
  });

  it("other_outcome asks for a required Title instead of Name", () => {
    setup({ kind: "other_outcome" });
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByLabelText("Title")).toBeRequired();
  });

  it("project shows skills", () => {
    setup({ kind: "project", skills: "React" });
    expect(screen.getByLabelText("Skills (comma separated)")).toHaveValue("React");
  });

  it("reports field changes as patches", () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "internship" } });
    expect(onChange).toHaveBeenCalledWith({ kind: "internship" });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "OS" } });
    expect(onChange).toHaveBeenCalledWith({ name: "OS" });
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2024-01-02" } });
    expect(onChange).toHaveBeenCalledWith({ start: "2024-01-02" });
  });

  it("submits through onSubmit", () => {
    const { onSubmit } = setup({ name: "OS" });
    fireEvent.click(screen.getByRole("button", { name: "Add to timeline" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("editing: legend, Save changes and Cancel edit", () => {
    const { onCancel } = setup({ name: "OS" }, { editing: true });
    expect(screen.getByRole("group", { name: "Edit entry" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel edit" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("announces an error once and disables submit while busy", () => {
    setup({}, { error: "name must contain letters or digits", busy: true });
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("name must contain letters or digits");
    expect(screen.getByRole("button", { name: "Add to timeline" })).toBeDisabled();
  });
});
