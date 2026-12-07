import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, publishExplainer: vi.fn(), rejectExplainer: vi.fn() };
});

import { StaffExplainers } from "@/components/StaffExplainers";
import {
  ApiError,
  publishExplainer,
  rejectExplainer,
  type StaffExplainer,
} from "@/lib/api";

const ex: StaffExplainer = {
  id: 4,
  role_key: "backend-engineer",
  role_name: "Backend Engineer",
  body: "Line one\n<b>not bold</b>",
  status: "pending",
  created_at: "2026-11-02T10:00:00Z",
  decided_at: null,
  author_person_id: 7,
  author_display_name: "Asha Rao",
  author_batch_year: 2023,
  email: "asha@example.com",
};

describe("StaffExplainers", () => {
  beforeEach(() => {
    vi.mocked(publishExplainer).mockReset();
    vi.mocked(rejectExplainer).mockReset();
    refresh.mockReset();
  });

  it("shows role, author, email and the full body as text", () => {
    const { container } = render(<StaffExplainers initial={[ex]} />);
    expect(screen.getByText("Backend Engineer")).toBeInTheDocument();
    expect(screen.getByText(/Asha Rao/)).toBeInTheDocument();
    expect(screen.getByText(/asha@example.com/)).toBeInTheDocument();
    expect(screen.getByText(/<b>not bold<\/b>/)).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
  });

  it("Publish and Reject call the right API", async () => {
    vi.mocked(publishExplainer).mockResolvedValue();
    vi.mocked(rejectExplainer).mockResolvedValue();
    render(<StaffExplainers initial={[ex, { ...ex, id: 5 }]} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Publish" })[0]);
    await waitFor(() => expect(publishExplainer).toHaveBeenCalledWith(4));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(rejectExplainer).toHaveBeenCalledWith(5));
  });

  it("shows 409 already decided", async () => {
    vi.mocked(publishExplainer).mockRejectedValue(new ApiError(409, "already decided"));
    render(<StaffExplainers initial={[ex]} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("already decided")).toBeInTheDocument();
  });

  it("empty state", () => {
    render(<StaffExplainers initial={[]} />);
    expect(screen.getByText("Nothing waiting for review.")).toBeInTheDocument();
  });
});
