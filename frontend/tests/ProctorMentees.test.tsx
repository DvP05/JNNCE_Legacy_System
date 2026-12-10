import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, listProctorMentees: vi.fn() };
});

import { ProctorMentees } from "@/components/ProctorMentees";
import { listProctorMentees, type GapItem, type MenteeRow } from "@/lib/api";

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

const hidden: MenteeRow = {
  mentee_id: 2,
  mentee_name: "Bala Gowda",
  batch_year: 2026,
  shared: false,
  display_name: null,
  target_role_name: null,
  target_note: null,
  top_gaps: null,
  steps_done: null,
  steps_total: null,
  last_updated: null,
  last_discussed_at: "2026-11-02T10:00:00Z",
};

const shared: MenteeRow = {
  mentee_id: 1,
  mentee_name: "Asha Kumar",
  batch_year: 2026,
  shared: true,
  display_name: "Asha K",
  target_role_name: "Software Engineer",
  target_note: null,
  top_gaps: [
    gap({ key: "dbms", entity_id: 1, name: "DBMS", share: 0.8 }),
    gap({ key: "os", entity_id: 2, name: "Operating Systems", share: 0.6 }),
    gap({ list: "skills", key: "py", entity_id: 3, name: "Python", share: 0.5 }),
  ],
  steps_done: 2,
  steps_total: 5,
  last_updated: new Date().toISOString(),
  last_discussed_at: null,
};

function row(name: string) {
  return screen.getByRole("heading", { name }).closest("li")!;
}

describe("ProctorMentees", () => {
  beforeEach(() => {
    vi.mocked(listProctorMentees).mockReset();
  });

  it("shows a non-shared mentee as name, batch and Not shared yet only", () => {
    render(<ProctorMentees initial={[hidden]} />);
    const li = row("Bala Gowda");
    expect(within(li).getByText("Not shared yet")).toBeInTheDocument();
    expect(li).toHaveTextContent("2026");
    expect(li.textContent).not.toMatch(/Steps|Last|Signed in|discussed|seniors|Target/i);
  });

  it("shows a shared mentee's target, top gaps, steps and dates", () => {
    render(<ProctorMentees initial={[shared]} />);
    const li = row("Asha Kumar");
    expect(within(li).getByText("Signed in as Asha K")).toBeInTheDocument();
    expect(li).toHaveTextContent("Software Engineer");
    expect(within(li).getByText("80% of seniors who became Software Engineer had DBMS.")).toBeInTheDocument();
    expect(within(li).getByText("50% of seniors who became Software Engineer had Python.")).toBeInTheDocument();
    expect(li).toHaveTextContent("Steps 2/5");
    expect(li).toHaveTextContent("Last updated their path today");
    expect(li).toHaveTextContent("Last discussed —");
    expect(li.textContent).not.toMatch(/Not shared yet/);
  });

  it("drops the display-name note when it matches the sheet name", () => {
    render(<ProctorMentees initial={[{ ...shared, display_name: "Asha Kumar" }]} />);
    expect(screen.queryByText(/Signed in as/)).toBeNull();
  });

  it("shows the too-few note instead of gaps when the target can't be shown", () => {
    render(
      <ProctorMentees
        initial={[{ ...shared, target_note: "Target has too few seniors yet", top_gaps: [] }]}
      />,
    );
    expect(screen.getByText("Target has too few seniors yet")).toBeInTheDocument();
  });

  it("links each mentee to their page", () => {
    render(<ProctorMentees initial={[shared, hidden]} />);
    expect(screen.getByRole("link", { name: "Asha Kumar" })).toHaveAttribute("href", "/proctor/1?shared=1");
    expect(screen.getByRole("link", { name: "Bala Gowda" })).toHaveAttribute("href", "/proctor/2");
  });

  it("each filter asks the API for its own list", async () => {
    vi.mocked(listProctorMentees).mockResolvedValue([hidden]);
    render(<ProctorMentees initial={[shared, hidden]} />);
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Shared" }));
    await waitFor(() => expect(listProctorMentees).toHaveBeenLastCalledWith("shared"));
    expect(screen.getByRole("button", { name: "Shared" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Not shared" }));
    await waitFor(() => expect(listProctorMentees).toHaveBeenLastCalledWith("not_shared"));

    fireEvent.click(screen.getByRole("button", { name: "Not discussed in 30 days" }));
    await waitFor(() => expect(listProctorMentees).toHaveBeenLastCalledWith("not_discussed_30d"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Asha Kumar" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => expect(listProctorMentees).toHaveBeenLastCalledWith(null));
  });

  it("keeps only the newest filter's answer", async () => {
    let first!: (v: MenteeRow[]) => void;
    vi.mocked(listProctorMentees)
      .mockReturnValueOnce(new Promise((r) => (first = r)))
      .mockResolvedValueOnce([hidden]);
    render(<ProctorMentees initial={[shared, hidden]} />);
    fireEvent.click(screen.getByRole("button", { name: "Shared" }));
    fireEvent.click(screen.getByRole("button", { name: "Not shared" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Asha Kumar" })).toBeNull());
    first([shared]);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("heading", { name: "Asha Kumar" })).toBeNull();
  });

  it("uses the given loader and opener in the staff view", async () => {
    const load = vi.fn().mockResolvedValue([shared]);
    const onOpen = vi.fn();
    render(<ProctorMentees initial={[shared]} load={load} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "Shared" }));
    await waitFor(() => expect(load).toHaveBeenCalledWith("shared"));
    expect(listProctorMentees).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Asha Kumar" }));
    expect(onOpen).toHaveBeenCalledWith(1);
  });

  it("says so when there are no mentees", () => {
    render(<ProctorMentees initial={[]} />);
    expect(screen.getByText("No mentees on your list yet")).toBeInTheDocument();
  });
});
