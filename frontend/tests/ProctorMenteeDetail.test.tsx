import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    markDiscussed: vi.fn(),
    notMyMentee: vi.fn(),
    getProctorMentee: vi.fn(),
    addRoadmapStep: vi.fn(),
    updateRoadmapStep: vi.fn(),
  };
});

import { ProctorMenteeDetail } from "@/components/ProctorMenteeDetail";
import {
  ApiError,
  addRoadmapStep,
  getProctorMentee,
  markDiscussed,
  notMyMentee,
  type GapItem,
  type MenteeDetail,
} from "@/lib/api";

const gap = (over: Partial<GapItem>): GapItem => ({
  list: "courses",
  key: "dbms",
  entity_id: 1,
  name: "DBMS",
  people: 8,
  share: 0.8,
  has: false,
  in_roadmap: false,
  ...over,
});

const detail: MenteeDetail = {
  row: {
    mentee_id: 7,
    mentee_name: "Asha Kumar",
    batch_year: 2026,
    shared: true,
    display_name: "Asha K",
    target_role_name: "Software Engineer",
    target_note: null,
    top_gaps: [gap({})],
    steps_done: 1,
    steps_total: 2,
    last_updated: "2026-12-01T10:00:00Z",
    last_discussed_at: null,
  },
  radar: {
    target_role_key: "software-engineer",
    target_role_name: "Software Engineer",
    available: true,
    notice: null,
    cohort_size: 10,
    items: [
      gap({ key: "dbms", entity_id: 1, name: "DBMS", share: 0.8 }),
      gap({ key: "os", entity_id: 2, name: "Operating Systems", share: 0.6, has: true }),
      gap({ list: "skills", key: "py", entity_id: 3, name: "Python", share: 0.5, in_roadmap: true }),
    ],
    gaps: [],
    top_gaps: [],
  },
  roadmap: [
    {
      id: 11, title: "Python", entity_id: 3, kind: "skill", status: "doing",
      note: "Doing the NPTEL course", position: 0, done_at: null,
    },
    {
      id: 12, title: "Build a portfolio site", entity_id: null, kind: null, status: "done",
      note: null, position: 1, done_at: "2026-11-20T10:00:00Z",
    },
  ],
};

const hiddenDetail: MenteeDetail = {
  row: {
    ...detail.row,
    shared: false,
    display_name: null,
    target_role_name: null,
    top_gaps: null,
    steps_done: null,
    steps_total: null,
    last_updated: null,
  },
  radar: null,
  roadmap: null,
};

describe("ProctorMenteeDetail", () => {
  beforeEach(() => {
    vi.mocked(markDiscussed).mockReset();
    vi.mocked(notMyMentee).mockReset();
    vi.mocked(getProctorMentee).mockReset();
    vi.mocked(addRoadmapStep).mockReset();
  });

  it("shows the radar and roadmap read-only", () => {
    render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    expect(screen.getByText("80% of seniors who became Software Engineer had DBMS.")).toBeInTheDocument();
    expect(screen.getByText("Has this")).toBeInTheDocument();
    expect(screen.getByText("In their roadmap")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add to my roadmap/i })).toBeNull();
    expect(screen.getByText("Doing the NPTEL course")).toBeInTheDocument();
    expect(screen.getByText("Build a portfolio site")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: /move|delete/i })).toBeNull();
  });

  it("marks the mentee as discussed and says so", async () => {
    vi.mocked(markDiscussed).mockResolvedValue();
    vi.mocked(getProctorMentee).mockResolvedValue(detail);
    render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    expect(screen.getByText("Last discussed —")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark as discussed" }));
    await waitFor(() => expect(markDiscussed).toHaveBeenCalledWith(7));
    expect(await screen.findByText("Discussed today")).toBeInTheDocument();
    expect(screen.queryByText("Last discussed —")).toBeNull();
  });

  it("shows one alert when marking fails", async () => {
    vi.mocked(markDiscussed).mockRejectedValue(new ApiError(500, "boom"));
    render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    fireEvent.click(screen.getByRole("button", { name: "Mark as discussed" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Last discussed —")).toBeInTheDocument();
  });

  it("needs a confirm before Not my mentee removes anyone", async () => {
    vi.mocked(notMyMentee).mockResolvedValue();
    render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    fireEvent.click(screen.getByRole("button", { name: "Not my mentee" }));
    expect(notMyMentee).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm remove" }));
    await waitFor(() => expect(notMyMentee).toHaveBeenCalledWith(7));
    expect(await screen.findByRole("status")).toHaveTextContent(/no longer linked/);
    expect(screen.queryByText("80% of seniors who became Software Engineer had DBMS.")).toBeNull();
  });

  it("can back out of Not my mentee", () => {
    render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    fireEvent.click(screen.getByRole("button", { name: "Not my mentee" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Not my mentee" })).toBeInTheDocument();
    expect(notMyMentee).not.toHaveBeenCalled();
  });

  it("shows the server's reason when Not my mentee is refused", async () => {
    vi.mocked(notMyMentee).mockRejectedValue(
      new ApiError(409, "No student account is linked to this mentee."),
    );
    render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    fireEvent.click(screen.getByRole("button", { name: "Not my mentee" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No student account is linked to this mentee.");
  });

  it("gives staff no discuss or remove actions", () => {
    render(<ProctorMenteeDetail initial={detail} mode="staff" />);
    expect(screen.queryByRole("button", { name: "Mark as discussed" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Not my mentee" })).toBeNull();
    expect(screen.getByText("80% of seniors who became Software Engineer had DBMS.")).toBeInTheDocument();
  });

  it("shows a non-shared mentee as not shared yet, with nothing else about them", () => {
    render(<ProctorMenteeDetail initial={hiddenDetail} mode="proctor" />);
    expect(screen.getByText("Not shared yet")).toBeInTheDocument();
    expect(screen.queryByText(/stopped sharing/)).toBeNull();
    expect(screen.queryByText(/Steps|Signed in as|seniors who became/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Not my mentee" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mark as discussed" })).toBeInTheDocument();
  });

  it("says the student stopped sharing when they were shared a moment ago", () => {
    render(<ProctorMenteeDetail initial={hiddenDetail} mode="proctor" expectShared />);
    expect(screen.getByText("This student has stopped sharing.")).toBeInTheDocument();
  });

  it("drops the path when a refresh finds sharing withdrawn", async () => {
    vi.mocked(markDiscussed).mockResolvedValue();
    vi.mocked(getProctorMentee).mockResolvedValue(hiddenDetail);
    render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    fireEvent.click(screen.getByRole("button", { name: "Mark as discussed" }));
    expect(await screen.findByText("This student has stopped sharing.")).toBeInTheDocument();
    expect(screen.queryByText("80% of seniors who became Software Engineer had DBMS.")).toBeNull();
    expect(screen.queryByText("Doing the NPTEL course")).toBeNull();
  });

  it("shows the too-few note instead of the radar", () => {
    render(
      <ProctorMenteeDetail
        initial={{
          ...detail,
          row: { ...detail.row, target_note: "Target has too few seniors yet" },
          radar: { ...detail.radar!, available: false, notice: "Fewer than 5 seniors…", items: [] },
        }}
        mode="proctor"
      />,
    );
    expect(screen.getByText("Target has too few seniors yet")).toBeInTheDocument();
    expect(screen.queryByText(/Fewer than 5/)).toBeNull();
  });

  it("shows the cohort size only when a target is set", () => {
    const { unmount } = render(<ProctorMenteeDetail initial={detail} mode="proctor" />);
    expect(screen.getByText(/Aiming for · N=10/i)).toBeInTheDocument();
    unmount();
    render(
      <ProctorMenteeDetail
        initial={{
          ...detail,
          row: { ...detail.row, target_role_name: null, top_gaps: [] },
          radar: { ...detail.radar!, target_role_key: null, target_role_name: null, cohort_size: null, items: [] },
        }}
        mode="proctor"
      />,
    );
    expect(screen.getByText("No target yet")).toBeInTheDocument();
    expect(screen.queryByText(/N[=<]/)).toBeNull();
  });
});
