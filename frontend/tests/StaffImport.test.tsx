import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, previewImport: vi.fn(), commitImport: vi.fn() };
});

import { StaffImport } from "@/components/StaffImport";
import { ApiError, commitImport, previewImport, type ImportPreview } from "@/lib/api";

const preview: ImportPreview = {
  new: 12,
  updated: 3,
  unchanged: 40,
  skipped_claimed: 2,
  skipped_erased: 1,
  skipped_errors: 5,
  errors: [
    { sheet: "People", row: 7, column: "usn", message: "USN is missing." },
    { sheet: "Events", row: 12, column: null, message: "No person with that USN in this file." },
  ],
  new_vocabulary: { company: ["Acme Labs", "Zeta Systems"], skill: ["Rust"] },
};

const xlsx = () =>
  new File(["x"], "cse-2022.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

function pick(files: File[]) {
  const input = screen.getByLabelText(/spreadsheet/i) as HTMLInputElement;
  fireEvent.change(input, { target: { files } });
}

describe("StaffImport", () => {
  beforeEach(() => {
    vi.mocked(previewImport).mockReset();
    vi.mocked(commitImport).mockReset();
    refresh.mockReset();
  });

  it("links the xlsx template, the CSV templates and the fake-name sample", () => {
    render(<StaffImport />);
    const href = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");
    expect(href(/template \(\.xlsx\)/i)).toBe("/api/staff/import/template/legacy-import-template.xlsx");
    expect(screen.getByText(/CSV instead/)).toBeInTheDocument();
    expect(href("people.csv")).toBe("/api/staff/import/template/people.csv");
    expect(href("events.csv")).toBe("/api/staff/import/template/events.csv");
    const sample = screen.getByText(/Sample with fake names/);
    expect(within(sample).getByRole("link", { name: "people" })).toHaveAttribute(
      "href",
      "/api/staff/import/template/sample-people.csv",
    );
    expect(within(sample).getByRole("link", { name: "events" })).toHaveAttribute(
      "href",
      "/api/staff/import/template/sample-events.csv",
    );
  });

  it("accepts xlsx or csv, several files at once", () => {
    render(<StaffImport />);
    const input = screen.getByLabelText(/spreadsheet/i) as HTMLInputElement;
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", ".xlsx,.csv");
    expect(input.multiple).toBe(true);
  });

  it("keeps the import button disabled until a preview exists", async () => {
    vi.mocked(previewImport).mockResolvedValue(preview);
    render(<StaffImport />);
    expect(screen.getByRole("button", { name: /^Import/ })).toBeDisabled();
    pick([xlsx()]);
    expect(screen.getByRole("button", { name: /^Import/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Import 15 rows" })).toBeEnabled(),
    );
  });

  it("preview sends the chosen files and renders counts, row errors and new names", async () => {
    vi.mocked(previewImport).mockResolvedValue(preview);
    render(<StaffImport />);
    const f = xlsx();
    pick([f]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await waitFor(() => expect(previewImport).toHaveBeenCalledWith([f]));

    const counts: [string, string][] = [
      ["New", "12"],
      ["Updated", "3"],
      ["Unchanged", "40"],
      ["Claimed — skipped", "2"],
      ["Erased — skipped", "1"],
      ["Held back (fix errors)", "5"],
    ];
    for (const [label, value] of counts) {
      expect(await screen.findByText(label, { exact: true })).toBeInTheDocument();
      expect(screen.getByText(label, { exact: true }).parentElement).toHaveTextContent(value);
    }

    const table = screen.getByRole("table", { name: /problems/i });
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Sheet", "Row", "Column", "Problem"]);
    expect(within(table).getByText("USN is missing.")).toBeInTheDocument();
    expect(within(table).getByText("No person with that USN in this file.")).toBeInTheDocument();

    expect(screen.getByText("New names this import will add")).toBeInTheDocument();
    expect(screen.getByText("Acme Labs")).toBeInTheDocument();
    expect(screen.getByText("Rust")).toBeInTheDocument();
  });

  it("commit sends the same files and shows the result counts", async () => {
    vi.mocked(previewImport).mockResolvedValue(preview);
    vi.mocked(commitImport).mockResolvedValue({ ...preview, errors: [], new_vocabulary: {} });
    render(<StaffImport />);
    const f = xlsx();
    pick([f]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Import 15 rows" }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledWith([f]));
    expect(await screen.findByRole("status")).toHaveTextContent(/Imported/);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("choosing new files clears the old preview", async () => {
    vi.mocked(previewImport).mockResolvedValue(preview);
    render(<StaffImport />);
    pick([xlsx()]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await screen.findByRole("button", { name: "Import 15 rows" });
    pick([xlsx()]);
    expect(screen.getByRole("button", { name: /^Import/ })).toBeDisabled();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows one alert when the preview fails", async () => {
    vi.mocked(previewImport).mockRejectedValue(new ApiError(413, "File is too large."));
    render(<StaffImport />);
    pick([xlsx()]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("File is too large.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
  it("ignores a preview that comes back after the files changed", async () => {
    let resolve!: (v: ImportPreview) => void;
    vi.mocked(previewImport).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<StaffImport />);
    const first = xlsx();
    pick([first]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByLabelText(/spreadsheet/i)).toBeDisabled();
    // A pick that still lands mid-preview (the input is disabled in the UI).
    pick([new File(["y"], "other.csv", { type: "text/csv" })]);
    resolve(preview);
    await waitFor(() => expect(screen.getByLabelText(/spreadsheet/i)).toBeEnabled());
    expect(screen.getByRole("button", { name: /^Import/ })).toBeDisabled();
    expect(screen.queryByText("New names this import will add")).not.toBeInTheDocument();
  });

  it("commit sends exactly the files that were previewed", async () => {
    vi.mocked(previewImport).mockResolvedValue(preview);
    vi.mocked(commitImport).mockResolvedValue(preview);
    render(<StaffImport />);
    const people = new File(["p"], "people.csv", { type: "text/csv" });
    const events = new File(["e"], "events.csv", { type: "text/csv" });
    pick([people, events]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Import 15 rows" }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(commitImport).mock.calls[0][0];
    expect(sent).toHaveLength(2);
    expect(sent[0]).toBe(people);
    expect(sent[1]).toBe(events);
  });

  it("shows the server's reason when the import is refused", async () => {
    vi.mocked(previewImport).mockResolvedValue(preview);
    vi.mocked(commitImport).mockRejectedValue(
      new ApiError(422, "The file changed since the preview — preview it again."),
    );
    render(<StaffImport />);
    pick([xlsx()]);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Import 15 rows" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The file changed since the preview — preview it again.",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});
