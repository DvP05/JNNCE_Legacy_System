import { describe, expect, it } from "vitest";
import { NOT_ALUMNUS, showCardSection } from "@/lib/card";

describe("showCardSection (/me gating)", () => {
  it("hides the section for a current student, even if the switch defaults on", () => {
    expect(showCardSection({ eligible: false, reason: NOT_ALUMNUS })).toBe(false);
  });
  it("hides it when the card could not be loaded", () => {
    expect(showCardSection(null)).toBe(false);
  });
  it("shows an alumnus who is not eligible yet", () => {
    expect(showCardSection({ eligible: false, reason: "Add your first job or higher studies to your timeline to get a card." })).toBe(true);
  });
  it("shows an eligible alumnus", () => {
    expect(showCardSection({ eligible: true, reason: null })).toBe(true);
  });
});
