import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, writeLetter: vi.fn(), deleteLetter: vi.fn() };
});

import { YourLetters } from "@/components/YourLetters";
import { ApiError, deleteLetter, writeLetter, type MyLetter } from "@/lib/api";

const roles = [
  { role_key: "data-engineer", role_name: "Data Engineer" },
  { role_key: "analyst", role_name: "Analyst" },
];
const mk = (id: number, status: MyLetter["status"]): MyLetter => ({
  id,
  role_key: "analyst",
  role_name: "Analyst",
  open_semester: 2,
  body: `Letter ${id}`,
  status,
  created_at: "2026-01-01T00:00:00Z",
});

describe("YourLetters", () => {
  beforeEach(() => {
    vi.mocked(writeLetter).mockReset();
    vi.mocked(deleteLetter).mockReset();
    refresh.mockReset();
  });

  it("has a role select, a semester select and a counted textarea", () => {
    render(<YourLetters roles={roles} mine={[]} batchYear={2022} />);
    expect(screen.getByLabelText("Role for this letter")).toBeInTheDocument();
    expect(
      screen.getByText(
        'Letters show your name if your profile is public. Otherwise they read "A CSE (Data Science) senior, Class of 2022".',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Opens in semester")).toBeInTheDocument();
    expect(screen.getByLabelText("Your letter")).toBeInTheDocument();
    expect(screen.getByText("0/1200")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Your letter"), { target: { value: "hello" } });
    expect(screen.getByText("5/1200")).toBeInTheDocument();
  });

  it("sends the chosen role, semester and trimmed body", async () => {
    vi.mocked(writeLetter).mockResolvedValue(mk(9, "pending"));
    render(<YourLetters roles={roles} mine={[]} />);
    fireEvent.change(screen.getByLabelText("Role for this letter"), { target: { value: "analyst" } });
    fireEvent.change(screen.getByLabelText("Opens in semester"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Your letter"), { target: { value: "  Dear junior  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send letter for review" }));
    await waitFor(() => expect(writeLetter).toHaveBeenCalledWith("analyst", 4, "Dear junior"));
    expect(refresh).toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent("Sent for review");
  });

  it("blocks an empty or over-long letter", () => {
    render(<YourLetters roles={roles} mine={[]} />);
    const send = screen.getByRole("button", { name: "Send letter for review" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Your letter"), { target: { value: "x".repeat(1201) } });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Your letter"), { target: { value: "x".repeat(1200) } });
    expect(send).toBeEnabled();
  });

  it("shows one alert with the API's words on failure", async () => {
    vi.mocked(writeLetter).mockRejectedValue(new ApiError(422, "You can have 3 letters at a time."));
    render(<YourLetters roles={roles} mine={[]} />);
    fireEvent.change(screen.getByLabelText("Your letter"), { target: { value: "Hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Send letter for review" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("You can have 3 letters at a time.");
  });

  it("lists letters with their status badges", () => {
    render(<YourLetters roles={roles} mine={[mk(1, "pending"), mk(2, "published"), mk(3, "rejected")]} />);
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Rejected")).toBeInTheDocument();
    expect(screen.getAllByText("Opens in Sem 2")).toHaveLength(3);
  });

  it("confirms before deleting a letter", async () => {
    vi.mocked(deleteLetter).mockResolvedValue();
    render(<YourLetters roles={roles} mine={[mk(1, "pending")]} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Analyst" }));
    expect(deleteLetter).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete Analyst" }));
    await waitFor(() => expect(deleteLetter).toHaveBeenCalledWith(1));
    expect(refresh).toHaveBeenCalled();
  });

  it("locks the form while a claim is pending", () => {
    render(<YourLetters roles={roles} mine={[mk(1, "pending")]} pending />);
    expect(screen.getByRole("button", { name: "Send letter for review" })).toBeDisabled();
    expect(within(screen.getByRole("listitem")).getByRole("button", { name: "Delete Analyst" })).toBeDisabled();
  });
});
