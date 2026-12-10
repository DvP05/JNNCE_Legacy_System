import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PilotStats } from "@/components/PilotStats";
import type { PilotStats as Stats } from "@/lib/api";

const stats: Stats = {
  imported: 120,
  invited: 80,
  claimed: 31,
  pending_claims: 4,
  public_opt_ins: 22,
  signups_alumni: 35,
  signups_students: 210,
  signups_no_profile: 9,
  weekly_active: 57,
  views_7d: { pathway: 430, twins: 96 },
  students_with_target: 18,
  students_sharing: 14,
  discussions_30d: 6,
};

describe("PilotStats", () => {
  it("shows every pilot number under its exact label", () => {
    render(<PilotStats stats={stats} />);
    const pairs: [string, string][] = [
      ["Imported", "120"],
      ["Invited", "80"],
      ["Claimed", "31"],
      ["Awaiting approval", "4"],
      ["Public", "22"],
      ["Alumni sign-ups", "35"],
      ["Student sign-ups", "210"],
      ["Active this week", "57"],
      ["Path views (7 days)", "430"],
      ["Twins searches (7 days)", "96"],
      ["Students with a target", "18"],
      ["Students sharing", "14"],
      ["Discussions (30 days)", "6"],
    ];
    for (const [label, value] of pairs) {
      const el = screen.getByText(label, { exact: true });
      expect(el.parentElement).toHaveTextContent(value);
    }
  });

  it("reads 0 when a view counter is missing", () => {
    render(<PilotStats stats={{ ...stats, views_7d: {} }} />);
    expect(screen.getByText("Twins searches (7 days)").parentElement).toHaveTextContent("0");
  });
});
