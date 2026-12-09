import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    listInvites: vi.fn(),
    sendInvites: vi.fn(),
    sharedLink: vi.fn(),
    eraseImportedPerson: vi.fn(),
  };
});

import { StaffInvites } from "@/components/StaffInvites";
import {
  ApiError,
  eraseImportedPerson,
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
  it("shows the server's reason when a send is refused", async () => {
    vi.mocked(sendInvites).mockRejectedValue(
      new ApiError(429, "Too many requests. Try again in a few minutes."),
    );
    render(<StaffInvites initial={rows} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Asha Rao" }));
    fireEvent.click(screen.getByRole("button", { name: "Send email invites (1)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many requests. Try again in a few minutes.",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("keeps the success message when the reload after a send fails", async () => {
    vi.mocked(sendInvites).mockResolvedValue({ queued: 1, skipped_no_email: 0, skipped_claimed: 0 });
    vi.mocked(listInvites).mockRejectedValue(new Error("network"));
    render(<StaffInvites initial={rows} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Asha Rao" }));
    fireEvent.click(screen.getByRole("button", { name: "Send email invites (1)" }));
    const status = await screen.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent(/Refresh to see the latest states/));
    expect(status).toHaveTextContent(/1 queued/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a slow reply for an old filter never overwrites the newer one", async () => {
    let slow!: (v: InviteRow[]) => void;
    vi.mocked(listInvites)
      .mockReturnValueOnce(new Promise((r) => (slow = r)))
      .mockResolvedValueOnce([rows[2]]);
    render(<StaffInvites initial={rows} />);
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "claimed" } });
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "failed" } });
    await waitFor(() => expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument());
    slow([rows[4]]);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByText("Chetan S")).toBeInTheDocument();
    expect(screen.queryByText("Eshwar P")).not.toBeInTheDocument();
  });

  describe("erase", () => {
    beforeEach(() => {
      vi.mocked(eraseImportedPerson).mockReset();
      refresh.mockReset();
    });

    it("keeps the confirm disabled until the exact name is typed", () => {
      render(<StaffInvites initial={rows} />);
      fireEvent.click(screen.getByRole("button", { name: "Erase Asha Rao" }));
      const confirm = screen.getByRole("button", { name: "Erase Asha Rao for good" });
      const field = screen.getByLabelText("Type Asha Rao to confirm");
      expect(confirm).toBeDisabled();
      fireEvent.change(field, { target: { value: "asha rao" } });
      expect(confirm).toBeDisabled();
      fireEvent.change(field, { target: { value: "Asha Rao" } });
      expect(confirm).toBeEnabled();
    });

    it("erases, removes the row and refreshes", async () => {
      vi.mocked(eraseImportedPerson).mockResolvedValue(undefined);
      render(<StaffInvites initial={rows} />);
      fireEvent.click(screen.getByRole("button", { name: "Erase Asha Rao" }));
      fireEvent.change(screen.getByLabelText("Type Asha Rao to confirm"), {
        target: { value: "Asha Rao" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Erase Asha Rao for good" }));
      await waitFor(() => expect(eraseImportedPerson).toHaveBeenCalledWith(1, "Asha Rao"));
      await waitFor(() => expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument());
      expect(refresh).toHaveBeenCalled();
    });

    it("shows the server's 409 message and keeps the row", async () => {
      vi.mocked(eraseImportedPerson).mockRejectedValue(
        new ApiError(409, "This person has an account; they can erase it from their profile."),
      );
      render(<StaffInvites initial={rows} />);
      fireEvent.click(screen.getByRole("button", { name: "Erase Farah K" }));
      fireEvent.change(screen.getByLabelText("Type Farah K to confirm"), {
        target: { value: "Farah K" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Erase Farah K for good" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        /they can erase it from their profile.*Reject the claim first, in section 06/,
      );
      expect(screen.getAllByRole("alert")).toHaveLength(1);
      expect(screen.getAllByText("Farah K").length).toBeGreaterThan(0);
      expect(refresh).not.toHaveBeenCalled();
    });
  });
});
