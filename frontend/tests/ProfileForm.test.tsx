import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, createProfile: vi.fn(), updateProfile: vi.fn() };
});

import { ProfileForm, VisibilitySwitch } from "@/components/ProfileForm";
import { ApiError, createProfile, updateProfile } from "@/lib/api";

const REQUIRED = "Store my profile so juniors can learn from my path (required)";
const ADULT = "I am 18 or older";
const OPTIONAL =
  "Show my name on seniors lists and Path Twins (you can turn this off any time)";

describe("ProfileForm", () => {
  beforeEach(() => {
    vi.mocked(createProfile).mockReset();
    vi.mocked(updateProfile).mockReset();
    router.refresh.mockReset();
  });

  it("shows both consent checkboxes with the exact copy", () => {
    render(<ProfileForm />);
    expect(screen.getByLabelText(REQUIRED)).not.toBeChecked();
    expect(screen.getByLabelText(OPTIONAL)).not.toBeChecked();
  });

  it("disables submit until the required consent is given", () => {
    render(<ProfileForm />);
    const submit = screen.getByRole("button", { name: "Create my profile" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(REQUIRED));
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(ADULT));
    expect(submit).toBeEnabled();
  });

  it("disables the listing checkbox unless public is chosen", () => {
    render(<ProfileForm />);
    const listing = screen.getByLabelText(OPTIONAL);
    expect(listing).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Visibility"), { target: { value: "public_campus" } });
    expect(listing).toBeEnabled();
    fireEvent.click(listing);
    expect(listing).toBeChecked();
    fireEvent.change(screen.getByLabelText("Visibility"), { target: { value: "aggregate_only" } });
    expect(listing).toBeDisabled();
    expect(listing).not.toBeChecked();
  });

  it("disables submit for public without the listing consent", () => {
    render(<ProfileForm />);
    fireEvent.click(screen.getByLabelText(REQUIRED));
    fireEvent.click(screen.getByLabelText(ADULT));
    fireEvent.change(screen.getByLabelText("Visibility"), {
      target: { value: "public_campus" },
    });
    const submit = screen.getByRole("button", { name: "Create my profile" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(OPTIONAL));
    expect(submit).toBeEnabled();
  });

  it("submits the payload and refreshes", async () => {
    vi.mocked(createProfile).mockResolvedValue({} as never);
    render(<ProfileForm />);
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Asha K" } });
    fireEvent.change(screen.getByLabelText("Batch year"), { target: { value: "2024" } });
    fireEvent.click(screen.getByLabelText(REQUIRED));
    fireEvent.click(screen.getByLabelText(ADULT));
    fireEvent.click(screen.getByRole("button", { name: "Create my profile" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(createProfile).toHaveBeenCalledWith({
      display_name: "Asha K",
      batch_year: 2024,
      branch_code: "CSE",
      visibility: "aggregate_only",
      consent_profile_storage: true,
      confirm_adult: true,
      consent_public_listing: false,
    });
  });

  it("shows 422 detail messages near the submit button", async () => {
    vi.mocked(createProfile).mockRejectedValue(new ApiError(422, "unknown branch"));
    render(<ProfileForm />);
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Asha K" } });
    fireEvent.change(screen.getByLabelText("Batch year"), { target: { value: "2024" } });
    fireEvent.click(screen.getByLabelText(REQUIRED));
    fireEvent.click(screen.getByLabelText(ADULT));
    fireEvent.click(screen.getByRole("button", { name: "Create my profile" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("unknown branch");
  });
});

describe("VisibilitySwitch", () => {
  beforeEach(() => {
    vi.mocked(updateProfile).mockReset();
    router.refresh.mockReset();
  });

  it("turning on sends visibility and consent", async () => {
    vi.mocked(updateProfile).mockResolvedValue({} as never);
    render(<VisibilitySwitch visibility="aggregate_only" />);
    fireEvent.click(screen.getByLabelText(OPTIONAL));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(updateProfile).toHaveBeenCalledWith({
      visibility: "public_campus",
      consent_public_listing: true,
    });
  });

  it("turning off sends aggregate_only", async () => {
    vi.mocked(updateProfile).mockResolvedValue({} as never);
    render(<VisibilitySwitch visibility="public_campus" />);
    expect(screen.getByLabelText(OPTIONAL)).toBeChecked();
    fireEvent.click(screen.getByLabelText(OPTIONAL));
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith({ visibility: "aggregate_only" }),
    );
  });
});
