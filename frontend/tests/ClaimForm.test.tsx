import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, previewClaim: vi.fn(), confirmClaim: vi.fn() };
});

import { ClaimForm } from "@/components/ClaimForm";
import { ApiError, confirmClaim, previewClaim } from "@/lib/api";
import {
  ADULT_ATTESTATION,
  LISTING_CONSENT,
  REQUIRED_CONSENT,
} from "@/components/ConsentFields";

const rec = { display_name: "Asha Rao", batch_year: 2023, branch_code: "CSE", events: 4 };

async function ready() {
  vi.mocked(previewClaim).mockResolvedValue(rec);
  render(<ClaimForm token="tok" />);
  await screen.findByText(/Asha Rao/);
}

describe("ClaimForm", () => {
  beforeEach(() => {
    vi.mocked(previewClaim).mockReset();
    vi.mocked(confirmClaim).mockReset();
    router.push.mockReset();
    router.refresh.mockReset();
    sessionStorage.clear();
  });

  it("shows the record summary and gates submit on storage consent and 18+", async () => {
    await ready();
    expect(screen.getByText(/CSE/)).toBeInTheDocument();
    expect(screen.getByText(/4 timeline entries/)).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Claim this profile" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(REQUIRED_CONSENT));
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(ADULT_ATTESTATION));
    expect(submit).toBeEnabled();
  });

  it("requires listing consent when public", async () => {
    await ready();
    fireEvent.click(screen.getByLabelText(REQUIRED_CONSENT));
    fireEvent.click(screen.getByLabelText(ADULT_ATTESTATION));
    fireEvent.change(screen.getByLabelText("Visibility"), {
      target: { value: "public_campus" },
    });
    const submit = screen.getByRole("button", { name: "Claim this profile" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(LISTING_CONSENT));
    expect(submit).toBeEnabled();
  });

  it("submits and redirects to /me", async () => {
    await ready();
    vi.mocked(confirmClaim).mockResolvedValue({
      id: 1, display_name: "Asha Rao", batch_year: 2023, branch_code: "CSE",
      visibility: "aggregate_only",
    });
    fireEvent.click(screen.getByLabelText(REQUIRED_CONSENT));
    fireEvent.click(screen.getByLabelText(ADULT_ATTESTATION));
    fireEvent.click(screen.getByRole("button", { name: "Claim this profile" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/me"));
    expect(confirmClaim).toHaveBeenCalledWith({
      token: "tok",
      consent_profile_storage: true,
      confirm_adult: true,
      visibility: "aggregate_only",
      consent_public_listing: false,
    });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("shows API errors (409)", async () => {
    await ready();
    vi.mocked(confirmClaim).mockRejectedValue(new ApiError(409, "you already have a profile"));
    fireEvent.click(screen.getByLabelText(REQUIRED_CONSENT));
    fireEvent.click(screen.getByLabelText(ADULT_ATTESTATION));
    fireEvent.click(screen.getByRole("button", { name: "Claim this profile" }));
    expect(await screen.findByText("you already have a profile")).toBeInTheDocument();
  });

  it("clears the pending token on confirm success", async () => {
    sessionStorage.setItem("pendingClaim", "tok");
    vi.mocked(confirmClaim).mockResolvedValue({
      id: 1,
      display_name: "Asha Rao",
      batch_year: 2023,
      branch_code: "CSE",
      visibility: "aggregate_only",
    });
    await ready();
    fireEvent.click(screen.getByLabelText(REQUIRED_CONSENT));
    fireEvent.click(screen.getByLabelText(ADULT_ATTESTATION));
    fireEvent.click(screen.getByRole("button", { name: "Claim this profile" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/me"));
    expect(sessionStorage.getItem("pendingClaim")).toBeNull();
  });

  it("clears the pending token on a non-401 preview failure", async () => {
    sessionStorage.setItem("pendingClaim", "bad");
    vi.mocked(previewClaim).mockRejectedValue(new ApiError(400, "invalid"));
    render(<ClaimForm token="bad" />);
    await screen.findByText(/invalid or has expired/);
    expect(sessionStorage.getItem("pendingClaim")).toBeNull();
  });

  it("signed out: stores the token and links to /login", async () => {
    vi.mocked(previewClaim).mockRejectedValue(new ApiError(401, "nope"));
    render(<ClaimForm token="tok" />);
    expect(
      await screen.findByRole("link", { name: "Sign in to continue" }),
    ).toHaveAttribute("href", "/login");
    expect(sessionStorage.getItem("pendingClaim")).toBe("tok");
  });
});
