import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { ClaimPendingNotice, PENDING_BODY, PENDING_TITLE } from "@/components/ClaimPendingNotice";
import { ExplainerForm } from "@/components/ExplainerForm";
import { VisibilitySwitch } from "@/components/ProfileForm";
import { TimelineEditor } from "@/components/TimelineEditor";
import type { EventOut, MyExplainer } from "@/lib/api";

const ev: EventOut = {
  id: 1, kind: "course", name: "Operating Systems", org_name: null, title: null,
  semester: 5, start_date: null, end_date: null, skills: [], channel: null,
  verification: "staff_verified",
};
const mine: MyExplainer = {
  id: 2, role_key: "be", role_name: "Backend Engineer", body: "x".repeat(90),
  status: "published", created_at: "2026-11-01T00:00:00Z", decided_at: null,
};

describe("pending claim", () => {
  it("notice has the exact copy", () => {
    render(<ClaimPendingNotice />);
    expect(PENDING_TITLE).toBe("Almost there");
    expect(screen.getByRole("heading", { name: "Almost there" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "The department will confirm this is you, usually within a few days. Until then your record counts in totals but your name isn't shown.",
      ),
    ).toBeInTheDocument();
    expect(PENDING_BODY).toMatch(/^The department will confirm/);
  });

  it("visibility switch is disabled with the reason visible", () => {
    render(<VisibilitySwitch visibility="aggregate_only" pending />);
    const sw = screen.getByRole("switch");
    expect(sw).toBeDisabled();
    expect(sw).not.toBeChecked();
    expect(sw).toHaveAccessibleDescription(/waiting for staff approval/i);
  });

  it("timeline: read-only but visible; every write control disabled", () => {
    render(<TimelineEditor events={[ev]} pending />);
    expect(screen.getByText("Operating Systems")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Operating Systems" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete Operating Systems" })).toBeDisabled();
    expect(screen.getByLabelText("Kind")).toBeDisabled();
    expect(screen.getByRole("button", { name: /add|save/i })).toBeDisabled();
    expect(screen.getByText(/waiting for staff approval/i)).toBeInTheDocument();
  });

  it("explainers: form and delete disabled, text still readable", () => {
    render(
      <ExplainerForm roles={[{ role_key: "be", role_name: "Backend Engineer" }]} mine={[mine]} pending />,
    );
    expect(screen.getByLabelText("Your day")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send for review" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete Backend Engineer" })).toBeDisabled();
    expect(screen.getByText("x".repeat(90))).toBeInTheDocument();
    expect(screen.getByText(/waiting for staff approval/i)).toBeInTheDocument();
  });
});
