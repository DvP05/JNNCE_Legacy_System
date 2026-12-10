import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, setShare: vi.fn() };
});

import { ShareWithProctor } from "@/components/ShareWithProctor";
import { ApiError, setShare, type ShareState } from "@/lib/api";

const off: ShareState = { sharing: false, usn_known: false, usn_source: null, proctor_name: null, notice: null };
const SHARED = "Your proctor sees your target, gaps, roadmap and notes. You can turn this off any time.";
const sw = () => screen.getByRole("switch", { name: "Share with my proctor" });

describe("ShareWithProctor", () => {
  beforeEach(() => {
    vi.mocked(setShare).mockReset();
  });

  it("explains in one line what is shared", () => {
    render(<ShareWithProctor initial={off} />);
    expect(screen.getByText(SHARED)).toBeInTheDocument();
    expect(sw()).not.toBeChecked();
  });

  it("asks for a USN only when it is unknown", async () => {
    render(<ShareWithProctor initial={off} />);
    expect(screen.queryByLabelText("Your USN")).toBeNull();
    fireEvent.click(sw());
    expect(setShare).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Your USN")).toBeInTheDocument();
    expect(screen.getByText("As on your VTU marks card, e.g. 4JN19CS001")).toBeInTheDocument();
  });

  it("shares straight away when the USN is known", async () => {
    vi.mocked(setShare).mockResolvedValue({ ...off, sharing: true, usn_known: true, usn_source: "department", proctor_name: "Dr. Rao" });
    render(<ShareWithProctor initial={{ ...off, usn_known: true, usn_source: "department" }} />);
    fireEvent.click(sw());
    expect(screen.queryByLabelText("Your USN")).toBeNull();
    expect(setShare).toHaveBeenCalledWith(true);
    expect(await screen.findByText("Your proctor: Dr. Rao")).toBeInTheDocument();
    expect(sw()).toBeChecked();
  });

  it("sends the USN, then never echoes it back", async () => {
    vi.mocked(setShare).mockResolvedValue({
      sharing: true, usn_known: true, usn_source: "you", proctor_name: null,
      notice: "Your department hasn't listed a proctor for you yet.",
    });
    render(<ShareWithProctor initial={off} />);
    fireEvent.click(sw());
    fireEvent.change(screen.getByLabelText("Your USN"), { target: { value: "4jn24cs001" } });
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(setShare).toHaveBeenCalledWith(true, "4jn24cs001");
    expect(await screen.findByText("Your department hasn't listed a proctor for you yet.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Your USN")).toBeNull();
    expect(screen.queryByDisplayValue("4jn24cs001")).toBeNull();
    expect(screen.queryByText(/4jn24cs001/i)).toBeNull();
  });

  it("shows a USN conflict on the USN field, as the only alert", async () => {
    vi.mocked(setShare).mockRejectedValue(new ApiError(409, "This USN is already linked; ask your department."));
    render(<ShareWithProctor initial={off} />);
    fireEvent.click(sw());
    const field = screen.getByLabelText("Your USN");
    fireEvent.change(field, { target: { value: "4JN24CS002" } });
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This USN is already linked; ask your department.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field.getAttribute("aria-describedby")).toContain(alert.id);
  });

  it("turns sharing off", async () => {
    vi.mocked(setShare).mockResolvedValue({ ...off, usn_known: true, usn_source: "you" });
    render(<ShareWithProctor initial={{ ...off, sharing: true, usn_known: true, usn_source: "you", proctor_name: "Dr. Rao" }} />);
    expect(screen.getByText("Your proctor: Dr. Rao")).toBeInTheDocument();
    fireEvent.click(sw());
    expect(setShare).toHaveBeenCalledWith(false);
    await vi.waitFor(() => expect(sw()).not.toBeChecked());
  });

  it("is disabled while a claim is pending", () => {
    render(<ShareWithProctor initial={off} pending />);
    expect(sw()).toBeDisabled();
  });
});
