import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, writeExplainer: vi.fn(), deleteExplainer: vi.fn() };
});

import { ExplainerForm } from "@/components/ExplainerForm";
import {
  ApiError,
  deleteExplainer,
  writeExplainer,
  type MyExplainer,
} from "@/lib/api";

const roles = [
  { role_key: "backend-engineer", role_name: "Backend Engineer" },
  { role_key: "data-analyst", role_name: "Data Analyst" },
];
const mine = (id: number, status: MyExplainer["status"]): MyExplainer => ({
  id,
  role_key: "backend-engineer",
  role_name: "Backend Engineer",
  body: "My day body",
  status,
  created_at: "2026-11-02T10:00:00Z",
  decided_at: null,
});
const text = (n: number) => "a".repeat(n);

describe("ExplainerForm", () => {
  beforeEach(() => {
    vi.mocked(writeExplainer).mockReset();
    vi.mocked(deleteExplainer).mockReset();
    refresh.mockReset();
  });

  it("explains how the author is shown and the small-role rule", () => {
    const { unmount } = render(<ExplainerForm roles={roles} mine={[]} batchYear={2022} />);
    expect(
      screen.getByText(
        'Shown with your name if your profile is public, otherwise as "A 2022 graduate". On roles with fewer than 5 seniors, only notes from public profiles are shown.',
      ),
    ).toBeInTheDocument();
    unmount();
    render(<ExplainerForm roles={roles} mine={[]} />);
    expect(screen.getByText(/"A \{your batch year\} graduate"/)).toBeInTheDocument();
  });

  it("live count disables submit outside 80-1500", () => {
    render(<ExplainerForm roles={roles} mine={[]} />);
    const area = screen.getByLabelText("Your day");
    const submit = screen.getByRole("button", { name: "Send for review" });
    expect(screen.getByText("0 / 1500")).toBeInTheDocument();
    expect(submit).toBeDisabled();
    fireEvent.change(area, { target: { value: text(79) } });
    expect(screen.getByText("79 / 1500")).toBeInTheDocument();
    expect(submit).toBeDisabled();
    fireEvent.change(area, { target: { value: text(80) } });
    expect(submit).toBeEnabled();
    fireEvent.change(area, { target: { value: text(1500) } });
    expect(submit).toBeEnabled();
    fireEvent.change(area, { target: { value: text(1501) } });
    expect(submit).toBeDisabled();
    fireEvent.change(area, { target: { value: "   " + text(70) + "   " } });
    expect(submit).toBeDisabled();
  });

  it("submits the chosen role and shows Sent for review", async () => {
    vi.mocked(writeExplainer).mockResolvedValue(mine(1, "pending"));
    render(<ExplainerForm roles={roles} mine={[]} />);
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "data-analyst" } });
    fireEvent.change(screen.getByLabelText("Your day"), { target: { value: text(90) } });
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    expect(await screen.findByText("Sent for review")).toBeInTheDocument();
    expect(writeExplainer).toHaveBeenCalledWith("data-analyst", text(90));
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the API error", async () => {
    vi.mocked(writeExplainer).mockRejectedValue(
      new ApiError(409, "you already wrote one for this role"),
    );
    render(<ExplainerForm roles={roles} mine={[]} />);
    fireEvent.change(screen.getByLabelText("Your day"), { target: { value: text(90) } });
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    expect(await screen.findByText("you already wrote one for this role")).toBeInTheDocument();
  });

  it("lists own explainers with status badges and deletes", async () => {
    vi.mocked(deleteExplainer).mockResolvedValue();
    render(
      <ExplainerForm
        roles={roles}
        mine={[mine(1, "pending"), mine(2, "published"), mine(3, "rejected")]}
      />,
    );
    expect(screen.getByText("Pending review")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Not published")).toBeInTheDocument();
    // each note's button is named for its role, so a list of notes isn't a row of identical "Delete"s
    const del = screen.getAllByRole("button", { name: "Delete Backend Engineer" });
    expect(del).toHaveLength(3);
    fireEvent.click(del[1]);
    expect(deleteExplainer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete Backend Engineer" }));
    await waitFor(() => expect(deleteExplainer).toHaveBeenCalledWith(2));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("a published note's delete needs an inline confirm and can be cancelled", () => {
    render(<ExplainerForm roles={roles} mine={[mine(2, "published")]} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Backend Engineer" }));
    const confirm = screen.getByRole("button", { name: "Confirm delete Backend Engineer" });
    expect(confirm).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cancel deleting Backend Engineer" }));
    expect(deleteExplainer).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete Backend Engineer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm delete/ })).toBeNull();
  });
});
