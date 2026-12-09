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

const rec = {
  display_name: "Asha Rao",
  batch_year: 2023,
  branch_code: "CSE",
  events: 4,
  needs_usn: false,
};
const person = {
  id: 1, display_name: "Asha Rao", batch_year: 2023, branch_code: "CSE",
  visibility: "aggregate_only" as const,
};
const USN_HINT = "As on your VTU marks card, e.g. 4JN19CS001";

function consent() {
  fireEvent.click(screen.getByLabelText(REQUIRED_CONSENT));
  fireEvent.click(screen.getByLabelText(ADULT_ATTESTATION));
}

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
    vi.mocked(confirmClaim).mockResolvedValue({ status: "claimed", person });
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
      usn: null,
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
    vi.mocked(confirmClaim).mockResolvedValue({ status: "claimed", person });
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

  it("hides the USN field when the record needs none", async () => {
    await ready();
    expect(screen.queryByLabelText("Your USN")).not.toBeInTheDocument();
  });

  describe("shared link (needs_usn)", () => {
    async function readyUsn() {
      vi.mocked(previewClaim).mockResolvedValue({ ...rec, needs_usn: true });
      render(<ClaimForm token="tok" />);
      await screen.findByText(/Asha Rao/);
    }

    it("shows the USN field with its hint and gates submit on it", async () => {
      await readyUsn();
      const field = screen.getByLabelText("Your USN");
      expect(screen.getByText(USN_HINT)).toBeInTheDocument();
      expect(field).toHaveAccessibleDescription(USN_HINT);
      consent();
      const submit = screen.getByRole("button", { name: "Claim this profile" });
      expect(submit).toBeDisabled();
      fireEvent.change(field, { target: { value: " 4jn19cs001 " } });
      expect(submit).toBeEnabled();
    });

    it("sends the USN trimmed", async () => {
      await readyUsn();
      vi.mocked(confirmClaim).mockResolvedValue({ status: "claimed", person });
      fireEvent.change(screen.getByLabelText("Your USN"), { target: { value: " 4jn19cs001 " } });
      consent();
      fireEvent.click(screen.getByRole("button", { name: "Claim this profile" }));
      await waitFor(() =>
        expect(confirmClaim).toHaveBeenCalledWith(expect.objectContaining({ usn: "4jn19cs001" })),
      );
    });

    it("shows the 422 on the USN field, alone, and clears it on typing", async () => {
      await readyUsn();
      vi.mocked(confirmClaim).mockRejectedValue(
        new ApiError(422, "That USN doesn't match this record."),
      );
      fireEvent.change(screen.getByLabelText("Your USN"), { target: { value: "4JN19CS999" } });
      consent();
      fireEvent.click(screen.getByRole("button", { name: "Claim this profile" }));
      const msg = await screen.findByText("That USN doesn't match this record.");
      expect(screen.getAllByRole("alert")).toHaveLength(1);
      expect(screen.getByLabelText("Your USN")).toHaveAccessibleDescription(
        new RegExp("That USN doesn't match"),
      );
      expect(screen.getByLabelText("Your USN")).toBeInvalid();
      expect(msg).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Your USN"), { target: { value: "4JN19CS00" } });
      expect(screen.queryByText("That USN doesn't match this record.")).not.toBeInTheDocument();
    });

    it("a voided link (400) shows the expired screen", async () => {
      await readyUsn();
      vi.mocked(confirmClaim).mockRejectedValue(new ApiError(400, "link invalid or expired"));
      fireEvent.change(screen.getByLabelText("Your USN"), { target: { value: "4JN19CS001" } });
      consent();
      fireEvent.click(screen.getByRole("button", { name: "Claim this profile" }));
      expect(await screen.findByText(/invalid or has expired/)).toBeInTheDocument();
      expect(sessionStorage.getItem("pendingClaim")).toBeNull();
    });
  });

  it("pending: shows 'Almost there' with the exact copy and does not redirect", async () => {
    await ready();
    vi.mocked(confirmClaim).mockResolvedValue({ status: "pending", person });
    sessionStorage.setItem("pendingClaim", "tok");
    consent();
    fireEvent.click(screen.getByRole("button", { name: "Claim this profile" }));
    expect(await screen.findByRole("heading", { name: "Almost there" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "The department will confirm this is you, usually within a few days. Until then your record counts in totals but your name isn't shown.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your profile" })).toHaveAttribute("href", "/me");
    expect(router.push).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("pendingClaim")).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });
});
