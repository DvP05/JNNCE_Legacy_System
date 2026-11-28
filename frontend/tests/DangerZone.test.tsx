import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, exportData: vi.fn(), deleteAccount: vi.fn() };
});

import { DangerZone } from "@/components/DangerZone";
import { ApiError, deleteAccount, exportData } from "@/lib/api";

describe("DangerZone", () => {
  beforeEach(() => {
    vi.mocked(exportData).mockReset();
    vi.mocked(deleteAccount).mockReset();
    router.push.mockReset();
    router.refresh.mockReset();
  });

  it("download button calls exportData", async () => {
    vi.mocked(exportData).mockResolvedValue(undefined);
    render(<DangerZone email="a@b.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Download my data" }));
    await waitFor(() => expect(exportData).toHaveBeenCalled());
  });

  it("states what is kept after deletion", () => {
    render(<DangerZone email="a@b.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my profile and data" }));
    expect(
      screen.getByText(
        "This permanently deletes your profile, timeline and account. A record that you gave and withdrew consent is kept, without your name or email.",
      ),
    ).toBeInTheDocument();
  });

  it("confirm stays disabled until the email matches exactly", () => {
    render(<DangerZone email="a@b.com" />);
    expect(screen.queryByRole("button", { name: /Delete everything/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete my profile and data" }));
    const confirm = screen.getByRole("button", { name: "Delete everything for a@b.com" });
    expect(confirm).toBeDisabled();
    const input = screen.getByLabelText("Type your email to confirm");
    fireEvent.change(input, { target: { value: "a@b.co" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "A@b.com" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "a@b.com" } });
    expect(confirm).toBeEnabled();
  });

  it("deletes, then goes home and refreshes", async () => {
    vi.mocked(deleteAccount).mockResolvedValue(undefined);
    render(<DangerZone email="a@b.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my profile and data" }));
    fireEvent.change(screen.getByLabelText("Type your email to confirm"), {
      target: { value: "a@b.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete everything for a@b.com" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
    expect(deleteAccount).toHaveBeenCalledWith("a@b.com");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("shows an error when delete fails", async () => {
    vi.mocked(deleteAccount).mockRejectedValue(new ApiError(422, "email does not match"));
    render(<DangerZone email="a@b.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my profile and data" }));
    fireEvent.change(screen.getByLabelText("Type your email to confirm"), {
      target: { value: "a@b.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete everything for a@b.com" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("email does not match");
    expect(router.push).not.toHaveBeenCalled();
  });
});
