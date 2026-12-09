import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, listInvites: vi.fn(), sendInvites: vi.fn(), sharedLink: vi.fn() };
});

import { StaffInvites } from "@/components/StaffInvites";
import {
  exportLinksUrl,
  listInvites,
  sendInvites,
  sharedLink,
  type InviteRow,
} from "@/lib/api";

const row = (over: Partial<InviteRow>): InviteRow => ({
  person_id: 1,
  display_name: "Asha Rao",
  batch_year: 2022,
  has_email: true,
  state: "not_invited",
  invited_at: null,
  attempts: 0,
  last_error: null,
  ...over,
});

const rows: InviteRow[] = [
  row({ person_id: 1, display_name: "Asha Rao" }),
  row({ person_id: 2, display_name: "Bhavya N", has_email: false }),
  row({
    person_id: 3,
    display_name: "Chetan S",
    state: "failed",
    attempts: 3,
    last_error: "550 mailbox unavailable",
  }),
  row({
    person_id: 4,
    display_name: "Divya M",
    state: "invited",
    invited_at: "2026-12-01T09:30:00Z",
    attempts: 1,
  }),
  row({ person_id: 5, display_name: "Eshwar P", batch_year: 2021, state: "claimed" }),
  row({ person_id: 6, display_name: "Farah K", state: "pending" }),
  row({ person_id: 7, display_name: "Gagan R", state: "queued" }),
];

const rowFor = (name: string) => screen.getAllByText(name)[0].closest("tr") as HTMLElement;

describe("exportLinksUrl", () => {
  it("points at the CSV export, filtered by batch when given", () => {
    expect(exportLinksUrl()).toBe("/api/staff/invites/export.csv");
    expect(exportLinksUrl(2022)).toBe("/api/staff/invites/export.csv?batch_year=2022");
  });
});

describe("StaffInvites", () => {
  const writeText = vi.fn();
  beforeEach(() => {
    vi.mocked(listInvites).mockReset();
    vi.mocked(listInvites).mockResolvedValue(rows);
    vi.mocked(sendInvites).mockReset();
    vi.mocked(sharedLink).mockReset();
    writeText.mockReset();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("renders name, batch, state label, invited date and email yes/no", () => {
    render(<StaffInvites initial={rows} />);
    const table = screen.getByRole("table", { name: /invites/i });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(
      expect.arrayContaining(["Name", "Batch", "State", "Invited", "Email"]),
    );
    expect(within(rowFor("Asha Rao")).getByText("not invited")).toBeInTheDocument();
    expect(within(rowFor("Divya M")).getByText("invited")).toBeInTheDocument();
    expect(within(rowFor("Divya M")).getByText("2026-12-01")).toBeInTheDocument();
    expect(within(rowFor("Farah K")).getByText("awaiting approval")).toBeInTheDocument();
    expect(within(rowFor("Eshwar P")).getByText("claimed")).toBeInTheDocument();
    expect(within(rowFor("Gagan R")).getByText("queued")).toBeInTheDocument();
    expect(within(rowFor("Bhavya N")).getByText("No")).toBeInTheDocument();
    expect(within(rowFor("Asha Rao")).getByText("Yes")).toBeInTheDocument();
  });

  it("send passes exactly the selected ids", async () => {
    vi.mocked(sendInvites).mockResolvedValue({ queued: 1, skipped_no_email: 0, skipped_claimed: 0 });
    render(<StaffInvites initial={rows} />);
    const send = screen.getByRole("button", { name: /Send email invites/ });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Asha Rao" }));
    expect(screen.getByRole("button", { name: "Send email invites (1)" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Send email invites (1)" }));
    await waitFor(() => expect(sendInvites).toHaveBeenCalledWith([1]));
    expect(await screen.findByRole("status")).toHaveTextContent(/1 queued/);
  });

  it("Select all eligible picks rows with an email that are not invited or failed", async () => {
    vi.mocked(sendInvites).mockResolvedValue({ queued: 2, skipped_no_email: 0, skipped_claimed: 0 });
    render(<StaffInvites initial={rows} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all eligible" }));
    fireEvent.click(screen.getByRole("button", { name: "Send email invites (2)" }));
    await waitFor(() => expect(sendInvites).toHaveBeenCalledWith([1, 3]));
  });

  it("rows without an email or already claimed cannot be selected", () => {
    render(<StaffInvites initial={rows} />);
    expect(screen.getByRole("checkbox", { name: "Select Bhavya N" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Select Eshwar P" })).toBeDisabled();
  });

  it("Copy link fetches a shared link and puts it on the clipboard", async () => {
    vi.mocked(sharedLink).mockResolvedValue({ url: "https://legacy.test/claim#t=abc" });
    writeText.mockResolvedValue(undefined);
    render(<StaffInvites initial={rows} />);
    fireEvent.click(within(rowFor("Bhavya N")).getByRole("button", { name: /Copy link/ }));
    await waitFor(() => expect(sharedLink).toHaveBeenCalledWith(2));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://legacy.test/claim#t=abc"));
    expect(await screen.findByRole("status")).toHaveTextContent(/Copied/);
  });

  it("shows the link to copy by hand when the clipboard refuses", async () => {
    vi.mocked(sharedLink).mockResolvedValue({ url: "https://legacy.test/claim#t=xyz" });
    writeText.mockRejectedValue(new Error("denied"));
    render(<StaffInvites initial={rows} />);
    fireEvent.click(within(rowFor("Bhavya N")).getByRole("button", { name: /Copy link/ }));
    expect(await screen.findByDisplayValue("https://legacy.test/claim#t=xyz")).toBeInTheDocument();
  });

  it("Download links points at the export for the chosen batch", async () => {
    render(<StaffInvites initial={rows} />);
    expect(screen.getByRole("link", { name: "Download links (CSV)" })).toHaveAttribute(
      "href",
      "/api/staff/invites/export.csv",
    );
    fireEvent.change(screen.getByLabelText("Batch"), { target: { value: "2022" } });
    await waitFor(() =>
      expect(listInvites).toHaveBeenCalledWith({ batch_year: 2022, state: null }),
    );
    expect(screen.getByRole("link", { name: "Download links (CSV)" })).toHaveAttribute(
      "href",
      "/api/staff/invites/export.csv?batch_year=2022",
    );
  });

  it("filters by state", async () => {
    render(<StaffInvites initial={rows} />);
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "failed" } });
    await waitFor(() =>
      expect(listInvites).toHaveBeenCalledWith({ batch_year: null, state: "failed" }),
    );
  });

  it("failed rows show the error and a Retry that re-sends that person", async () => {
    vi.mocked(sendInvites).mockResolvedValue({ queued: 1, skipped_no_email: 0, skipped_claimed: 0 });
    render(<StaffInvites initial={rows} />);
    const r = rowFor("Chetan S");
    expect(within(r).getByText("550 mailbox unavailable")).toBeInTheDocument();
    fireEvent.click(within(r).getByRole("button", { name: /Retry/ }));
    await waitFor(() => expect(sendInvites).toHaveBeenCalledWith([3]));
  });
});
