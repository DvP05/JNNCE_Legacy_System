import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    previewProctorImport: vi.fn(),
    commitProctorImport: vi.fn(),
    staffProctorView: vi.fn(),
    staffProctorMentee: vi.fn(),
    markDiscussed: vi.fn(),
    listProctorBlocks: vi.fn(),
    clearProctorBlock: vi.fn(),
    releaseTypedUsn: vi.fn(),
  };
});

import { StaffProctors } from "@/components/StaffProctors";
import {
  ApiError,
  clearProctorBlock,
  commitProctorImport,
  releaseTypedUsn,
  listProctorBlocks,
  previewProctorImport,
  staffProctorMentee,
  staffProctorView,
  type MenteeDetail,
  type MenteeRow,
  type ProctorImportResult,
  type ProctorSummary,
} from "@/lib/api";

const clean: ProctorImportResult = {
  proctors: 2,
  mentees: 4,
  matched_students: 1,
  skipped_erased: 0,
  errors: [],
  committed: false,
};
const withErrors: ProctorImportResult = {
  ...clean,
  errors: [{ sheet: "Proctors", row: 3, column: "mentee_usn", message: "USN is missing." }],
};

const proctors: ProctorSummary[] = [
  { id: 1, name: "Dr Meera Rao", email: "meera@example.com", mentees: 2 },
  { id: 2, name: "Prof Anil Iyer", email: "anil@example.com", mentees: 2 },
];

const row: MenteeRow = {
  mentee_id: 5,
  mentee_name: "Asha Kumar",
  batch_year: 2026,
  shared: true,
  display_name: null,
  target_role_name: "Software Engineer",
  target_note: null,
  top_gaps: [],
  steps_done: 0,
  steps_total: 0,
  last_updated: null,
  last_discussed_at: null,
};

const csv = (name = "proctors.csv") => new File(["x"], name, { type: "text/csv" });

function pick(files: File[]) {
  fireEvent.change(screen.getByLabelText(/proctor sheet/i), { target: { files } });
}

describe("StaffProctors", () => {
  beforeEach(() => {
    for (const f of [
      previewProctorImport,
      commitProctorImport,
      staffProctorView,
      staffProctorMentee,
      listProctorBlocks,
      clearProctorBlock,
      releaseTypedUsn,
    ]) {
      vi.mocked(f).mockReset();
    }
    vi.mocked(listProctorBlocks).mockResolvedValue([]);
    refresh.mockReset();
  });

  it("links the proctor template and the sample", () => {
    render(<StaffProctors proctors={proctors} />);
    expect(screen.getByRole("link", { name: /template \(\.csv\)/i })).toHaveAttribute(
      "href",
      "/api/staff/proctor-import/template/proctors.csv",
    );
    expect(screen.getByRole("link", { name: /sample/i })).toHaveAttribute(
      "href",
      "/api/staff/proctor-import/template/sample-proctors.csv",
    );
  });

  it("previews, then imports exactly the previewed files", async () => {
    vi.mocked(previewProctorImport).mockResolvedValue(clean);
    vi.mocked(commitProctorImport).mockResolvedValue({ ...clean, committed: true });
    render(<StaffProctors proctors={proctors} />);
    expect(screen.getByRole("button", { name: /^Import/ })).toBeDisabled();
    const f = csv();
    pick([f]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await waitFor(() => expect(previewProctorImport).toHaveBeenCalledWith([f]));
    const counts = await screen.findByRole("list", { name: "Preview counts" });
    expect(within(counts).getByText("Proctors").parentElement).toHaveTextContent("2");
    expect(within(counts).getByText("Mentees").parentElement).toHaveTextContent("4");
    expect(within(counts).getByText("Matched students").parentElement).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: "Import 4 rows" }));
    await waitFor(() => expect(commitProctorImport).toHaveBeenCalledTimes(1));
    expect(vi.mocked(commitProctorImport).mock.calls[0][0][0]).toBe(f);
    expect(await screen.findByRole("status")).toHaveTextContent(/Imported proctors\.csv/);
    expect(refresh).toHaveBeenCalled();
  });

  it("locks the file input while a preview runs and drops a stale answer", async () => {
    let resolve!: (v: ProctorImportResult) => void;
    vi.mocked(previewProctorImport).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<StaffProctors proctors={proctors} />);
    pick([csv()]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByLabelText(/proctor sheet/i)).toBeDisabled();
    pick([csv("other.csv")]);
    resolve(clean);
    await waitFor(() => expect(screen.getByLabelText(/proctor sheet/i)).toBeEnabled());
    expect(screen.getByRole("button", { name: /^Import/ })).toBeDisabled();
  });

  it("holds the import while the preview has errors, and lists them", async () => {
    vi.mocked(previewProctorImport).mockResolvedValue(withErrors);
    render(<StaffProctors proctors={proctors} />);
    pick([csv()]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const table = await screen.findByRole("table", { name: /problems/i });
    expect(within(table).getByText("USN is missing.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import 4 rows" })).toBeDisabled();
    expect(screen.getByText("Fix the errors before importing.")).toBeInTheDocument();
  });

  it("keeps the preview when the server refuses the commit", async () => {
    vi.mocked(previewProctorImport).mockResolvedValue(clean);
    vi.mocked(commitProctorImport).mockResolvedValue({ ...withErrors, committed: false });
    render(<StaffProctors proctors={proctors} />);
    pick([csv()]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Import 4 rows" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Fix the errors before importing.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("table", { name: /problems/i })).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("opens a proctor's list read-only, with no discuss button", async () => {
    vi.mocked(staffProctorView).mockResolvedValue([row]);
    const detail: MenteeDetail = {
      row,
      radar: {
        target_role_key: "software-engineer",
        target_role_name: "Software Engineer",
        available: true,
        notice: null,
        cohort_size: 10,
        items: [],
        gaps: [],
        top_gaps: [],
      },
      roadmap: [],
    };
    vi.mocked(staffProctorMentee).mockResolvedValue(detail);
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "2" } });
    await waitFor(() => expect(staffProctorView).toHaveBeenCalledWith(2, null));
    fireEvent.click(await screen.findByRole("button", { name: "Asha Kumar" }));
    await waitFor(() => expect(staffProctorMentee).toHaveBeenCalledWith(2, 5));
    expect(await screen.findByRole("heading", { name: "Asha Kumar", level: 3 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as discussed" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Not my mentee" })).toBeNull();
  });

  it("says when no proctors are loaded yet", () => {
    render(<StaffProctors proctors={[]} />);
    expect(screen.getByText(/No proctors yet/)).toBeInTheDocument();
  });

  it("lists a proctor's blocks and clears one only after a confirm", async () => {
    vi.mocked(staffProctorView).mockResolvedValue([row]);
    vi.mocked(listProctorBlocks)
      .mockResolvedValueOnce([{ person_id: 42, display_name: "Asha K" }])
      .mockResolvedValueOnce([]);
    vi.mocked(clearProctorBlock).mockResolvedValue();
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "1" } });
    await waitFor(() => expect(listProctorBlocks).toHaveBeenCalledWith(1));
    const blocks = await screen.findByRole("list", { name: "Blocks" });
    expect(within(blocks).getByText("Asha K")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear Asha K" }));
    expect(clearProctorBlock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm clear Asha K" }));
    await waitFor(() => expect(clearProctorBlock).toHaveBeenCalledWith(1, 42));
    expect(await screen.findByText("No blocks.")).toBeInTheDocument();
    expect(listProctorBlocks).toHaveBeenCalledTimes(2);
  });

  it("says No blocks. when there are none", async () => {
    vi.mocked(staffProctorView).mockResolvedValue([row]);
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "2" } });
    expect(await screen.findByText("No blocks.")).toBeInTheDocument();
  });

  it("focuses the mentee heading on open and keeps the filter on the way back", async () => {
    vi.mocked(staffProctorView).mockResolvedValue([row]);
    vi.mocked(staffProctorMentee).mockResolvedValue({ row, radar: null, roadmap: [] });
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "1" } });
    fireEvent.click(await screen.findByRole("button", { name: "Shared" }));
    await waitFor(() => expect(staffProctorView).toHaveBeenLastCalledWith(1, "shared"));
    fireEvent.click(await screen.findByRole("button", { name: "Asha Kumar" }));
    await waitFor(() => {
      const active = document.activeElement as HTMLElement;
      expect(active.tagName).toBe("H3");
      expect(active).toHaveTextContent("Asha Kumar");
    });
    fireEvent.click(screen.getByRole("button", { name: /Back to Dr Meera Rao/ }));
    expect(await screen.findByRole("button", { name: "Shared" })).toHaveAttribute("aria-pressed", "true");
  });
  it("offers Release USN only on rows whose typed USN matches, and confirms first", async () => {
    const typed: MenteeRow = { ...row, typed_usn_match: true };
    vi.mocked(staffProctorView).mockResolvedValueOnce([typed, { ...row, mentee_id: 6, mentee_name: "Ben" }]);
    vi.mocked(staffProctorView).mockResolvedValueOnce([{ ...typed, typed_usn_match: false }]);
    vi.mocked(releaseTypedUsn).mockResolvedValue();
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "1" } });
    await screen.findByRole("button", { name: "Release Asha Kumar" });
    expect(screen.getAllByRole("button", { name: /^Release / })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Release Asha Kumar" }));
    expect(releaseTypedUsn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm release Asha Kumar" }));
    await waitFor(() => expect(releaseTypedUsn).toHaveBeenCalledWith(1, 5));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Release / })).toBeNull());
    expect(staffProctorView).toHaveBeenCalledTimes(2);
  });

  it("shows one alert when a release fails", async () => {
    vi.mocked(staffProctorView).mockResolvedValue([{ ...row, typed_usn_match: true }]);
    vi.mocked(releaseTypedUsn).mockRejectedValue(new ApiError(409, "No typed USN to release."));
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "1" } });
    fireEvent.click(await screen.findByRole("button", { name: "Release Asha Kumar" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm release Asha Kumar" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("No typed USN to release.");
  });

  it("words the release plainly", async () => {
    vi.mocked(staffProctorView).mockResolvedValue([{ ...row, typed_usn_match: true }]);
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "1" } });
    await screen.findByRole("button", { name: "Release Asha Kumar" });
    expect(
      screen.getByText(
        "Matched by a USN the student typed. If it isn't theirs, release it: they drop off this list and must enter their USN again.",
      ),
    ).toBeInTheDocument();
  });

  it("lets staff retry after a failed release", async () => {
    vi.mocked(staffProctorView).mockResolvedValue([{ ...row, typed_usn_match: true }]);
    vi.mocked(releaseTypedUsn).mockRejectedValue(new ApiError(500, "boom"));
    render(<StaffProctors proctors={proctors} />);
    fireEvent.change(screen.getByLabelText("Proctor"), { target: { value: "1" } });
    fireEvent.click(await screen.findByRole("button", { name: "Release Asha Kumar" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm release Asha Kumar" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Release Asha Kumar" })).toBeEnabled();
  });
});
