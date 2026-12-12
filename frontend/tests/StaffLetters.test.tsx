import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, publishLetter: vi.fn(), rejectLetter: vi.fn() };
});

import { StaffLetters } from "@/components/StaffLetters";
import { ApiError, publishLetter, rejectLetter, type StaffLetter } from "@/lib/api";

const letter: StaffLetter = {
  id: 4,
  role_key: "analyst",
  role_name: "Analyst",
  open_semester: 5,
  body: "Dear junior\nstay curious",
  status: "pending",
  created_at: "2026-01-01T00:00:00Z",
  decided_at: null,
  author_person_id: 7,
  author_display_name: "Asha K",
  author_batch_year: 2023,
  email: "asha@example.com",
};

describe("StaffLetters", () => {
  beforeEach(() => {
    vi.mocked(publishLetter).mockReset();
    vi.mocked(rejectLetter).mockReset();
    refresh.mockReset();
  });

  it("shows role, semester, author batch and the body", () => {
    render(<StaffLetters initial={[letter]} />);
    expect(screen.getByText("Analyst")).toBeInTheDocument();
    expect(screen.getByText(/Sem 5/)).toBeInTheDocument();
    expect(screen.getByText(/batch 2023/i)).toBeInTheDocument();
    expect(screen.getByText(/Dear junior/).textContent).toBe("Dear junior\nstay curious");
  });

  it("publishes in one click and drops the row", async () => {
    vi.mocked(publishLetter).mockResolvedValue();
    render(<StaffLetters initial={[letter]} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(publishLetter).toHaveBeenCalledWith(4));
    expect(await screen.findByText("Nothing waiting for review.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("confirms before rejecting", async () => {
    vi.mocked(rejectLetter).mockResolvedValue();
    render(<StaffLetters initial={[letter]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject Analyst" }));
    expect(rejectLetter).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm reject Analyst" }));
    await waitFor(() => expect(rejectLetter).toHaveBeenCalledWith(4));
  });

  it("shows a single alert when a decision fails", async () => {
    vi.mocked(publishLetter).mockRejectedValue(new ApiError(409, "Already decided."));
    render(<StaffLetters initial={[letter]} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("Already decided.");
  });

  it("says so when nothing waits", () => {
    render(<StaffLetters initial={[]} />);
    expect(screen.getByText("Nothing waiting for review.")).toBeInTheDocument();
  });
});
