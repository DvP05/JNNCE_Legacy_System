import { describe, expect, it } from "vitest";
import { mainLinks } from "@/lib/nav";
import type { Me } from "@/lib/api";

const me = (over: Partial<Me> = {}): Me => ({
  account: { email: "a@example.com", role: "user" },
  person: null,
  claim_pending: false,
  is_student: false,
  is_proctor: false,
  ...over,
});

const labels = (m: Me | null) => mainLinks(m).map((l) => l.label);

describe("mainLinks", () => {
  it("shows Proctor only to proctors", () => {
    expect(labels(me())).not.toContain("Proctor");
    expect(labels(null)).not.toContain("Proctor");
    expect(labels(me({ is_proctor: true }))).toContain("Proctor");
    expect(mainLinks(me({ is_proctor: true })).find((l) => l.label === "Proctor")?.href).toBe("/proctor");
  });

  it("keeps the existing links in their order", () => {
    expect(labels(null)).toEqual(["Roles", "Path Twins", "Explore"]);
    expect(labels(me({ account: { email: "s@example.com", role: "staff" }, is_proctor: true }))).toEqual([
      "Roles",
      "Path Twins",
      "Explore",
      "My profile",
      "Proctor",
      "Staff",
    ]);
  });
});
