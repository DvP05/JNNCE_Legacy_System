import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, createVouchLink: vi.fn(), withdrawVouch: vi.fn() };
});

import { TrustStatus } from "@/components/TrustStatus";
import { ApiError, createVouchLink, withdrawVouch, type TrustOut } from "@/lib/api";

const base: TrustOut = {
  counted: false,
  via: null,
  vouches_received: 0,
  vouches_given: 0,
  open_links: 0,
};

describe("TrustStatus", () => {
  beforeEach(() => {
    vi.mocked(createVouchLink).mockReset();
    vi.mocked(withdrawVouch).mockReset();
    router.refresh.mockReset();
  });

  it.each([
    ["seed", "pre-loaded by the department"],
    ["import", "pre-loaded by the department"],
    ["staff", "staff verification"],
    ["vouch", "a batchmate's vouch"],
  ] as const)("counted via %s", (via, text) => {
    render(<TrustStatus trust={{ ...base, counted: true, via }} given={[]} />);
    expect(
      screen.getByText(
        `Your profile counts toward branch statistics (verified by ${text})`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create a vouch link" })).toBeNull();
  });

  it("not counted: shows ask and creates a link with copy and WhatsApp share", async () => {
    vi.mocked(createVouchLink).mockResolvedValue({
      url: "http://x.test/vouch#token=abc&d",
      expires_at: "2026-12-20T00:00:00Z",
    });
    render(<TrustStatus trust={base} given={[]} />);
    expect(
      screen.getByText(
        "Your profile doesn't count toward statistics yet. Ask a batchmate from your branch (±1 year) to vouch for you.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create a vouch link" }));
    const input = (await screen.findByLabelText("Vouch link")) as HTMLInputElement;
    expect(input.value).toBe("http://x.test/vouch#token=abc&d");
    expect(input).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    const wa = screen.getByRole("link", { name: /WhatsApp/ });
    expect(wa).toHaveAttribute(
      "href",
      "https://wa.me/?text=" +
        encodeURIComponent(
          "Please vouch for my JNNCE Legacy profile: http://x.test/vouch#token=abc&d",
        ),
    );
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("copies to the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.mocked(createVouchLink).mockResolvedValue({ url: "http://x/v", expires_at: "" });
    render(<TrustStatus trust={base} given={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Create a vouch link" }));
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("http://x/v"));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
  });

  it("429 shows the open-links message", async () => {
    vi.mocked(createVouchLink).mockRejectedValue(new ApiError(429, "too many"));
    render(<TrustStatus trust={base} given={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Create a vouch link" }));
    expect(
      await screen.findByText("You already have 3 open links — use one of those first."),
    ).toBeInTheDocument();
  });

  it("lists vouches given and withdraws one", async () => {
    vi.mocked(withdrawVouch).mockResolvedValue(undefined);
    render(
      <TrustStatus
        trust={{ ...base, counted: true, via: "seed" }}
        given={[
          { vouch_id: 7, display_name: "Asha <b>K</b>", batch_year: 2023, created_at: "" },
        ]}
      />,
    );
    expect(screen.getByText(/Asha <b>K<\/b>/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Withdraw/ }));
    await waitFor(() => expect(withdrawVouch).toHaveBeenCalledWith(7));
    await waitFor(() => expect(screen.queryByText(/Asha/)).toBeNull());
    expect(router.refresh).toHaveBeenCalled();
  });
});
