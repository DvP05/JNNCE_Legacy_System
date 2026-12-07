import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { PendingLinkResume } from "@/components/PendingLinkResume";

describe("PendingLinkResume", () => {
  beforeEach(() => sessionStorage.clear());

  it("renders nothing without a pending token", () => {
    const { container } = render(<PendingLinkResume />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows vouch and claim banners with fragment links and clears on click", async () => {
    sessionStorage.setItem("pendingVouch", "a b");
    sessionStorage.setItem("pendingClaim", "c");
    render(<PendingLinkResume />);
    const v = await screen.findByRole("link", { name: /vouch link waiting/ });
    expect(v).toHaveAttribute("href", "/vouch#token=a%20b");
    const c = screen.getByRole("link", { name: /claim link waiting/ });
    expect(c).toHaveAttribute("href", "/claim#token=c");
    expect(c.getAttribute("href")).not.toContain("?");
    fireEvent.click(v);
    expect(sessionStorage.getItem("pendingVouch")).toBeNull();
    expect(sessionStorage.getItem("pendingClaim")).toBe("c");
  });
});
