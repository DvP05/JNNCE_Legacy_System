import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, setCardEnabled: vi.fn() };
});

import { YourCard } from "@/components/YourCard";
import { ApiError, setCardEnabled, type MyCardOut } from "@/lib/api";

const URL_ = "https://legacy.example/card/abc123xyz0";
const live: MyCardOut = {
  eligible: true,
  enabled: true,
  reason: null,
  url: URL_,
  card: {
    display_name: "Asha K",
    batch_year: 2023,
    branch_short: "CSE (Data Science)",
    outcome_kind: "job",
    role_name: "Data Engineer",
    company_name: "Acme",
    program_name: null,
    juniors: null,
    slug: "abc123xyz0",
  },
};
const off: MyCardOut = { eligible: true, enabled: false, reason: null, url: null, card: null };
const reason = "Add your first job or higher studies to your timeline to get a card.";
const ineligible: MyCardOut = { eligible: false, enabled: false, reason, url: null, card: null };

const toggle = () => screen.getByRole("switch", { name: "Show my card" });

describe("YourCard", () => {
  beforeEach(() => {
    vi.mocked(setCardEnabled).mockReset();
  });

  it("eligible: previews the card and offers copy, WhatsApp and download", () => {
    render(<YourCard initial={live} />);
    expect(screen.getByText("Asha K")).toBeInTheDocument();
    expect(screen.getByText("Data Engineer at Acme")).toBeInTheDocument();
    expect(toggle()).toBeChecked();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Share on WhatsApp" })).toHaveAttribute(
      "href",
      `https://wa.me/?text=${encodeURIComponent(URL_)}`,
    );
    expect(screen.getByRole("link", { name: "Download image" })).toHaveAttribute(
      "href",
      "/card/abc123xyz0/opengraph-image",
    );
  });

  it("encodes the WhatsApp text", () => {
    render(<YourCard initial={live} />);
    const href = screen.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href")!;
    expect(href).toBe("https://wa.me/?text=https%3A%2F%2Flegacy.example%2Fcard%2Fabc123xyz0");
    expect(href.slice("https://wa.me/?text=".length)).not.toMatch(/[:/]/);
  });

  it("copies the link", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<YourCard initial={live} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL_));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

  it("turned off: only the switch, no preview or share actions", () => {
    render(<YourCard initial={off} />);
    expect(toggle()).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Share on WhatsApp" })).toBeNull();
  });

  it("ineligible: shows the exact reason and no switch", () => {
    render(<YourCard initial={ineligible} />);
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("toggling calls the PUT and shows the new card", async () => {
    vi.mocked(setCardEnabled).mockResolvedValue(live);
    render(<YourCard initial={off} />);
    fireEvent.click(toggle());
    await waitFor(() => expect(setCardEnabled).toHaveBeenCalledWith(true));
    expect(await screen.findByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(toggle()).toBeChecked();
  });

  it("turning off removes the preview", async () => {
    vi.mocked(setCardEnabled).mockResolvedValue(off);
    render(<YourCard initial={live} />);
    fireEvent.click(toggle());
    await waitFor(() => expect(setCardEnabled).toHaveBeenCalledWith(false));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull());
  });

  it("one alert on error, and the switch goes back", async () => {
    vi.mocked(setCardEnabled).mockRejectedValue(new ApiError(409, "Your claim is waiting for review."));
    render(<YourCard initial={off} />);
    fireEvent.click(toggle());
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(1));
    expect(screen.getByRole("alert")).toHaveTextContent("Your claim is waiting for review.");
    expect(toggle()).not.toBeChecked();
  });

  it("locks the switch while a claim is pending", () => {
    render(<YourCard initial={off} pending />);
    expect(toggle()).toBeDisabled();
  });
});
