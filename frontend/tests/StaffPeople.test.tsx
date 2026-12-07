import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh, push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    listStaffPeople: vi.fn(),
    verifyPerson: vi.fn(),
    unverifyPerson: vi.fn(),
    createClaimLink: vi.fn(),
  };
});

import { StaffClaimLinks } from "@/components/StaffClaimLinks";
import { StaffPeople } from "@/components/StaffPeople";
import {
  ApiError,
  createClaimLink,
  listStaffPeople,
  unverifyPerson,
  verifyPerson,
  type StaffPerson,
} from "@/lib/api";

const asha: StaffPerson = {
  person_id: 7,
  display_name: "Asha Rao",
  batch_year: 2023,
  branch_code: "CSE",
  origin: "self_service",
  email: "asha@example.com",
  counted: false,
  via: null,
  created_at: "2026-11-02T10:00:00Z",
};
const seed: StaffPerson = {
  ...asha,
  person_id: 9,
  display_name: "Ravi K",
  origin: "seed",
  email: null,
  counted: true,
  via: "seed",
};

describe("StaffPeople", () => {
  beforeEach(() => {
    vi.mocked(listStaffPeople).mockReset();
    vi.mocked(listStaffPeople).mockResolvedValue([]);
    vi.mocked(verifyPerson).mockReset();
    vi.mocked(unverifyPerson).mockReset();
    refresh.mockReset();
  });

  it("renders rows with email, or a dash when none", () => {
    render(<StaffPeople initial={[asha, seed]} />);
    expect(screen.getAllByText("Asha Rao").length).toBeGreaterThan(0);
    expect(screen.getAllByText("asha@example.com").length).toBeGreaterThan(0);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("Verify calls the API for that person and refreshes", async () => {
    vi.mocked(verifyPerson).mockResolvedValue({ ...asha, counted: true, via: "staff" });
    render(<StaffPeople initial={[asha]} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Verify" })[0]);
    await waitFor(() => expect(verifyPerson).toHaveBeenCalledWith(7));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows Verify only when not verified and Unverify only when verified", () => {
    const verified: StaffPerson = { ...asha, person_id: 11, counted: true, via: "staff" };
    render(<StaffPeople initial={[asha, verified]} />);
    expect(screen.getAllByRole("button", { name: "Verify" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Unverify" })).toHaveLength(1);
  });

  it("Unverify calls the API", async () => {
    vi.mocked(unverifyPerson).mockResolvedValue(asha);
    render(<StaffPeople initial={[{ ...asha, counted: true, via: "staff" }]} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Unverify" })[0]);
    await waitFor(() => expect(unverifyPerson).toHaveBeenCalledWith(7));
  });

  it("shows an API error inline", async () => {
    vi.mocked(verifyPerson).mockRejectedValue(new ApiError(404, "person not found"));
    render(<StaffPeople initial={[asha]} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Verify" })[0]);
    expect(await screen.findByText("person not found")).toBeInTheDocument();
  });

  it("the state filter refetches and shows person ids", async () => {
    vi.mocked(listStaffPeople).mockResolvedValue([seed]);
    render(<StaffPeople initial={[asha]} />);
    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "all" } });
    await waitFor(() => expect(listStaffPeople).toHaveBeenCalledWith("all"));
    expect((await screen.findAllByText("Ravi K")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("#9").length).toBeGreaterThan(0);
  });

  it("empty list says so", () => {
    render(<StaffPeople initial={[]} />);
    expect(screen.getByText("No profiles here.")).toBeInTheDocument();
  });
});

describe("StaffClaimLinks", () => {
  beforeEach(() => {
    vi.mocked(createClaimLink).mockReset();
  });

  it("creates a link for the typed id and shows the URL", async () => {
    vi.mocked(createClaimLink).mockResolvedValue({
      url: "http://x/claim#token=abc",
      expires_at: "2026-12-20T00:00:00Z",
    });
    render(<StaffClaimLinks />);
    fireEvent.change(screen.getByLabelText("Person ID"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Create claim link" }));
    const input = (await screen.findByLabelText("Claim link")) as HTMLInputElement;
    expect(input.value).toBe("http://x/claim#token=abc");
    expect(input.readOnly).toBe(true);
    expect(createClaimLink).toHaveBeenCalledWith(9);
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("shows 422 detail inline", async () => {
    vi.mocked(createClaimLink).mockRejectedValue(
      new ApiError(422, "profile already claimed"),
    );
    render(<StaffClaimLinks />);
    fireEvent.change(screen.getByLabelText("Person ID"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Create claim link" }));
    expect(await screen.findByText("profile already claimed")).toBeInTheDocument();
  });

  it("clears the shown link when the person id changes", async () => {
    vi.mocked(createClaimLink).mockResolvedValue({
      url: "http://x/claim#token=abc",
      expires_at: "2026-12-20T00:00:00Z",
    });
    render(<StaffClaimLinks />);
    const id = screen.getByLabelText("Person ID");
    fireEvent.change(id, { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Create claim link" }));
    await screen.findByLabelText("Claim link");
    fireEvent.change(id, { target: { value: "10" } });
    expect(screen.queryByLabelText("Claim link")).not.toBeInTheDocument();
  });

  it("button is disabled until an id is entered", () => {
    render(<StaffClaimLinks />);
    expect(screen.getByRole("button", { name: "Create claim link" })).toBeDisabled();
  });
});
