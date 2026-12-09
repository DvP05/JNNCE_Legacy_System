import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, approveClaim: vi.fn(), rejectClaim: vi.fn() };
});

import { StaffClaimRequests } from "@/components/StaffClaimRequests";
import { ApiError, approveClaim, rejectClaim, type ClaimRequest } from "@/lib/api";

const req = (over: Partial<ClaimRequest>): ClaimRequest => ({
  id: 11,
  person_id: 3,
  display_name: "Asha Rao",
  batch_year: 2022,
  claimant_email: "asha@gmail.com",
  send_mode: "email",
  usn_matched: false,
  email_matched: true,
  created_at: "2026-12-01T09:30:00Z",
  ...over,
});

describe("StaffClaimRequests", () => {
  beforeEach(() => {
    vi.mocked(approveClaim).mockReset();
    vi.mocked(rejectClaim).mockReset();
    refresh.mockReset();
  });

  it("shows an empty state", () => {
    render(<StaffClaimRequests initial={[]} />);
    expect(screen.getByText("No claims waiting for approval.")).toBeInTheDocument();
  });

  it("shows name, batch, claimant email, how invited and the check result", () => {
    render(
      <StaffClaimRequests
        initial={[
          req({}),
          req({
            id: 12,
            display_name: "Bhavya N",
            claimant_email: "bhavya@x.com",
            send_mode: "shared",
            email_matched: false,
            usn_matched: true,
          }),
        ]}
      />,
    );
    expect(screen.getByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getAllByText(/Batch of 2022/)[0]).toBeInTheDocument();
    expect(screen.getByText("asha@gmail.com")).toBeInTheDocument();
    expect(screen.getAllByText("Email")[0]).toBeInTheDocument();
    expect(screen.getByText("Email matches")).toBeInTheDocument();
    expect(screen.getAllByText("Shared link")[0]).toBeInTheDocument();
    expect(screen.getByText("Email differs")).toBeInTheDocument();
    expect(screen.getByText("USN matched")).toBeInTheDocument();
  });

  it("Approve acts directly and refreshes", async () => {
    vi.mocked(approveClaim).mockResolvedValue();
    render(<StaffClaimRequests initial={[req({}), req({ id: 12, display_name: "Bhavya N" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve Asha Rao" }));
    await waitFor(() => expect(approveClaim).toHaveBeenCalledWith(11));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
    expect(screen.getByText("Bhavya N")).toBeInTheDocument();
  });

  it("Reject needs a confirm, then calls the reject route", async () => {
    vi.mocked(rejectClaim).mockResolvedValue();
    render(<StaffClaimRequests initial={[req({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject Asha Rao" }));
    expect(rejectClaim).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm reject Asha Rao" }));
    await waitFor(() => expect(rejectClaim).toHaveBeenCalledWith(11));
    await waitFor(() => expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument());
  });

  it("cancelling a reject calls nothing", () => {
    render(<StaffClaimRequests initial={[req({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject Asha Rao" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel rejecting Asha Rao" }));
    expect(rejectClaim).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Reject Asha Rao" })).toBeInTheDocument();
  });

  it("shows the server's message once and keeps the row on failure; 409 drops it", async () => {
    vi.mocked(approveClaim).mockRejectedValue(new ApiError(409, "Already decided."));
    render(<StaffClaimRequests initial={[req({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve Asha Rao" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Already decided.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    await waitFor(() => expect(screen.queryByText("asha@gmail.com")).not.toBeInTheDocument());
  });
});
