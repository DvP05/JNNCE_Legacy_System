import { fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, previewVouch: vi.fn(), confirmVouch: vi.fn() };
});

import { VouchConfirm } from "@/components/VouchConfirm";
import { ApiError, confirmVouch, previewVouch } from "@/lib/api";
import { useFragmentToken } from "@/lib/useFragmentToken";

const person = { display_name: "Asha Rao", batch_year: 2023, branch_code: "CSE" };

describe("VouchConfirm", () => {
  beforeEach(() => {
    vi.mocked(previewVouch).mockReset();
    vi.mocked(confirmVouch).mockReset();
    sessionStorage.clear();
  });

  it("previews, does not confirm until the click, then shows success", async () => {
    vi.mocked(previewVouch).mockResolvedValue(person);
    vi.mocked(confirmVouch).mockResolvedValue({ status: "ok" });
    render(<VouchConfirm token="tok" />);
    const btn = await screen.findByRole("button", { name: "Yes, I know them" });
    expect(screen.getByText("Vouch for Asha Rao, CSE (Data Science) 2023?")).toBeInTheDocument();
    expect(confirmVouch).not.toHaveBeenCalled();
    fireEvent.click(btn);
    expect(await screen.findByText(/Thanks — you vouched for Asha Rao/)).toBeInTheDocument();
    expect(confirmVouch).toHaveBeenCalledWith("tok");
  });

  it("shows the 422 message", async () => {
    vi.mocked(previewVouch).mockResolvedValue(person);
    vi.mocked(confirmVouch).mockRejectedValue(
      new ApiError(422, "only pre-loaded or staff-verified profiles can vouch"),
    );
    render(<VouchConfirm token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, I know them" }));
    expect(
      await screen.findByText("only pre-loaded or staff-verified profiles can vouch"),
    ).toBeInTheDocument();
  });

  it("clears the pending token on confirm success", async () => {
    sessionStorage.setItem("pendingVouch", "tok");
    vi.mocked(previewVouch).mockResolvedValue(person);
    vi.mocked(confirmVouch).mockResolvedValue({ status: "ok" });
    render(<VouchConfirm token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, I know them" }));
    await screen.findByText(/Thanks — you vouched/);
    expect(sessionStorage.getItem("pendingVouch")).toBeNull();
  });

  it("clears the pending token on a non-401 preview failure", async () => {
    sessionStorage.setItem("pendingVouch", "bad");
    vi.mocked(previewVouch).mockRejectedValue(new ApiError(400, "link invalid or expired"));
    render(<VouchConfirm token="bad" />);
    await screen.findByText(/invalid or has expired/);
    expect(sessionStorage.getItem("pendingVouch")).toBeNull();
  });

  it("signed out: stores the token and links to /login", async () => {
    vi.mocked(previewVouch).mockRejectedValue(new ApiError(401, "not signed in"));
    render(<VouchConfirm token="tok" />);
    const link = await screen.findByRole("link", { name: "Sign in to continue" });
    expect(link).toHaveAttribute("href", "/login");
    expect(sessionStorage.getItem("pendingVouch")).toBe("tok");
  });

  it("invalid link", async () => {
    vi.mocked(previewVouch).mockRejectedValue(new ApiError(400, "link invalid or expired"));
    render(<VouchConfirm token="bad" />);
    expect(await screen.findByText(/invalid or has expired/)).toBeInTheDocument();
  });

  it("empty token is invalid without calling preview", async () => {
    render(<VouchConfirm token="" />);
    expect(await screen.findByText(/invalid or has expired/)).toBeInTheDocument();
    expect(previewVouch).not.toHaveBeenCalled();
  });
});

describe("useFragmentToken", () => {
  it("captures the token and strips the hash once under StrictMode", () => {
    window.history.replaceState({ keep: 1 }, "", "/vouch#token=abc123");
    const spy = vi.spyOn(window.history, "replaceState");
    function Probe() {
      const t = useFragmentToken();
      return <p>{t === null ? "pending" : `token:${t}`}</p>;
    }
    render(
      <StrictMode>
        <Probe />
      </StrictMode>,
    );
    expect(screen.getByText("token:abc123")).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ keep: 1 }, "", "/vouch");
    expect(window.location.hash).toBe("");
    spy.mockRestore();
  });
});
