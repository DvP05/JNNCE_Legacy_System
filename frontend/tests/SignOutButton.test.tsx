import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, logout: vi.fn() };
});

import { SignOutButton } from "@/components/SignOutButton";
import { logout } from "@/lib/api";

describe("SignOutButton", () => {
  it("shows an error when logout fails", async () => {
    vi.mocked(logout).mockRejectedValue(new Error("boom"));
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't sign out — try again.",
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("signs out and goes home", async () => {
    vi.mocked(logout).mockResolvedValue(undefined);
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
  });
});
