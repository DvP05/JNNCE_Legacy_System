import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, addEvent: vi.fn(), updateEvent: vi.fn(), deleteEvent: vi.fn() };
});

import { TimelineEditor } from "@/components/TimelineEditor";
import { ApiError, addEvent, deleteEvent, updateEvent, type EventOut } from "@/lib/api";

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

function pickKind(kind: string) {
  fireEvent.change(screen.getByLabelText("Kind"), { target: { value: kind } });
}

describe("TimelineEditor form fields", () => {
  beforeEach(() => {
    vi.mocked(addEvent).mockReset();
    vi.mocked(updateEvent).mockReset();
    vi.mocked(deleteEvent).mockReset();
    router.refresh.mockReset();
  });

  it("defaults to course with Name and Semester", () => {
    render(<TimelineEditor events={[]} />);
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Semester")).toBeInTheDocument();
    expect(screen.queryByLabelText("Company")).toBeNull();
  });

  it("internship shows Company", () => {
    render(<TimelineEditor events={[]} />);
    pickKind("internship");
    expect(screen.getByLabelText("Company")).toBeInTheDocument();
    expect(screen.getByLabelText("Role / title")).toBeInTheDocument();
    expect(screen.getByLabelText("Semester")).toBeInTheDocument();
  });

  it("other_outcome hides Name, requires Title, hides Semester", () => {
    render(<TimelineEditor events={[]} />);
    pickKind("other_outcome");
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByLabelText("Title")).toBeRequired();
    expect(screen.queryByLabelText("Semester")).toBeNull();
  });

  it("hides Semester for job and higher_study; job shows Role, Company, channel", () => {
    render(<TimelineEditor events={[]} />);
    pickKind("job");
    expect(screen.queryByLabelText("Semester")).toBeNull();
    expect(screen.getByLabelText("Role")).toBeInTheDocument();
    expect(screen.getByLabelText("Company")).toBeInTheDocument();
    expect(screen.getByLabelText("How you got in")).toBeInTheDocument();
    pickKind("higher_study");
    expect(screen.queryByLabelText("Semester")).toBeNull();
    expect(screen.queryByLabelText("Company")).toBeNull();
    expect(screen.queryByLabelText("How you got in")).toBeNull();
  });

  it("project shows skills", () => {
    render(<TimelineEditor events={[]} />);
    pickKind("project");
    expect(screen.getByLabelText("Skills (comma separated)")).toBeInTheDocument();
  });

  it("submits a job with only relevant fields and refreshes", async () => {
    vi.mocked(addEvent).mockResolvedValue({} as never);
    render(<TimelineEditor events={[]} />);
    pickKind("job");
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Backend Engineer" } });
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "Acme" } });
    fireEvent.change(screen.getByLabelText("How you got in"), { target: { value: "ppo" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to timeline" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(addEvent).toHaveBeenCalledWith({
      kind: "job",
      name: "Backend Engineer",
      org_name: "Acme",
      channel: "ppo",
      start_date: null,
      end_date: null,
    });
  });

  it("submits a project with skills split on commas", async () => {
    vi.mocked(addEvent).mockResolvedValue({} as never);
    render(<TimelineEditor events={[]} />);
    pickKind("project");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Web" } });
    fireEvent.change(screen.getByLabelText("Semester"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Skills (comma separated)"), {
      target: { value: "React, SQL ,," },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to timeline" }));
    await waitFor(() => expect(addEvent).toHaveBeenCalled());
    expect(addEvent).toHaveBeenCalledWith({
      kind: "project",
      name: "Web",
      semester: 4,
      skills: ["React", "SQL"],
      start_date: null,
      end_date: null,
    });
  });

  it("shows 422 messages inline", async () => {
    vi.mocked(addEvent).mockRejectedValue(
      new ApiError(422, "name must contain letters or digits"),
    );
    render(<TimelineEditor events={[]} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "!!!" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to timeline" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "name must contain letters or digits",
    );
  });
});

describe("TimelineEditor list", () => {
  beforeEach(() => {
    vi.mocked(updateEvent).mockReset();
    vi.mocked(deleteEvent).mockReset();
    router.refresh.mockReset();
  });

  it("groups by semester then outcomes", () => {
    render(
      <TimelineEditor
        events={[
          ev({ id: 1, semester: 5, name: "OS" }),
          ev({ id: 2, kind: "job", semester: null, name: "SDE", org_name: "Acme" }),
          ev({ id: 3, semester: 3, name: "DSA" }),
        ]}
      />,
    );
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Semester 3", "Semester 5", "Outcomes"]);
  });

  it("editing prefills and PATCHes, then refreshes", async () => {
    vi.mocked(updateEvent).mockResolvedValue({} as never);
    render(<TimelineEditor events={[ev({ id: 7, name: "OS" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit OS" }));
    expect(screen.getByLabelText("Name")).toHaveValue("OS");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Operating Systems" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(updateEvent).toHaveBeenCalledWith(7, {
      kind: "course",
      name: "Operating Systems",
      semester: 5,
      start_date: null,
      end_date: null,
    });
  });

  it("deletes an event after the inline confirm", async () => {
    vi.mocked(deleteEvent).mockResolvedValue(undefined);
    render(<TimelineEditor events={[ev({ id: 9, name: "OS" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete OS" }));
    expect(deleteEvent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete OS" }));
    await waitFor(() => expect(deleteEvent).toHaveBeenCalledWith(9));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("deleting the entry being edited resets the form", async () => {
    vi.mocked(deleteEvent).mockResolvedValue(undefined);
    render(<TimelineEditor events={[ev({ id: 9, name: "OS" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit OS" }));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete OS" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete OS" }));
    expect(await screen.findByRole("button", { name: "Add to timeline" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
  });

  it("shows a failed delete once, as an alert", async () => {
    vi.mocked(deleteEvent).mockRejectedValue(new ApiError(404, "event not found"));
    render(<TimelineEditor events={[ev({ id: 9, name: "OS" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete OS" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete OS" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("event not found");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
});
