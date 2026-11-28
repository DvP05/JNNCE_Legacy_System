import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, previewLink: vi.fn(), verifyLink: vi.fn() };
});

import { VerifyLink } from "@/components/VerifyLink";
import { ApiError, previewLink, verifyLink } from "@/lib/api";

const INVALID = "This sign-in link is invalid or has expired.";

describe("VerifyLink", () => {
  beforeEach(() => {
    vi.mocked(previewLink).mockReset();
    vi.mocked(verifyLink).mockReset();
    router.replace.mockReset();
    router.refresh.mockReset();
  });

  it("previews, does not verify until clicked, then redirects", async () => {
    vi.mocked(previewLink).mockResolvedValue({ email_masked: "d***@example.com" });
    vi.mocked(verifyLink).mockResolvedValue({ redirect: "/me" });
    render(<VerifyLink token="tok" />);
    const btn = await screen.findByRole("button", {
      name: "Continue as d***@example.com",
    });
    expect(
      screen.getByRole("heading", { name: "Finish signing in" }),
    ).toBeInTheDocument();
    expect(previewLink).toHaveBeenCalledWith("tok");
    expect(verifyLink).not.toHaveBeenCalled();
    fireEvent.click(btn);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me"));
    expect(verifyLink).toHaveBeenCalledWith("tok");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("shows invalid-link copy when preview returns 400", async () => {
    vi.mocked(previewLink).mockRejectedValue(new ApiError(400, "link invalid or expired"));
    render(<VerifyLink token="bad" />);
    expect(await screen.findByText(INVALID)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request a new link" })).toHaveAttribute("href", "/login");
  });

  it.each([
    ["//evil.com", "/"],
    ["https://evil.com", "/"],
    ["/\\evil.com", "/"],
    ["/me", "/me"],
  ])("redirect %s goes to %s", async (redirect, expected) => {
    vi.mocked(previewLink).mockResolvedValue({ email_masked: "d***@example.com" });
    vi.mocked(verifyLink).mockResolvedValue({ redirect });
    render(<VerifyLink token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /Continue as/ }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(expected));
  });

  it("empty token goes straight to invalid without calling preview", async () => {
    render(<VerifyLink token="" />);
    expect(await screen.findByText(INVALID)).toBeInTheDocument();
    expect(previewLink).not.toHaveBeenCalled();
  });

  it("shows invalid-link copy when verify returns 400", async () => {
    vi.mocked(previewLink).mockResolvedValue({ email_masked: "d***@example.com" });
    vi.mocked(verifyLink).mockRejectedValue(new ApiError(400, "link invalid or expired"));
    render(<VerifyLink token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /Continue as/ }));
    expect(await screen.findByText(INVALID)).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
