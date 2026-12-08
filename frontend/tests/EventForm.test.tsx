import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventForm } from "@/components/EventForm";
import { EMPTY_FORM, type FormState } from "@/lib/timeline";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), search }));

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

  describe("suggestions from the safe vocabulary", () => {
    afterEach(() => vi.useRealTimers());

    it.each([
      ["course", "Name", ["course"]],
      ["project", "Name", ["project_domain"]],
      ["job", "Role", ["role"]],
      ["job", "Company", ["company"]],
      ["internship", "Company", ["company"]],
    ] as const)("%s: %s suggests %j", async (kind, label, kinds) => {
      vi.useFakeTimers();
      search.mockReset().mockResolvedValue([]);
      setup({ kind });
      const box = screen.getByRole("combobox", { name: label });
      fireEvent.change(box, { target: { value: "ma" } });
      await act(async () => vi.advanceTimersByTime(200));
      expect(search.mock.calls[0][1]).toMatchObject({ kinds });
    });

    it("free-text fields stay plain where there is no vocabulary to suggest", () => {
      setup({ kind: "honor" });
      expect(screen.queryByRole("combobox", { name: "Name" })).toBeNull();
      expect(screen.getByLabelText("Name")).toBeRequired();
    });

    it("picking a suggestion fills the field; typed text is still accepted", async () => {
      vi.useFakeTimers();
      search.mockReset().mockResolvedValue([
        { kind: "course", key: "machine-learning", name: "Machine Learning", people: 23, href: null },
      ]);
      const { onChange } = setup();
      const box = screen.getByRole("combobox", { name: "Name" });
      expect(box).toBeRequired();
      fireEvent.change(box, { target: { value: "mach" } });
      expect(onChange).toHaveBeenLastCalledWith({ name: "mach" });
      await act(async () => vi.advanceTimersByTime(200));
      await act(async () => {});
      fireEvent.click(screen.getByRole("option", { name: /Machine Learning/ }));
      expect(onChange).toHaveBeenLastCalledWith({ name: "Machine Learning" });
    });
  });
});
