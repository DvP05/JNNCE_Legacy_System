import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MobileNav } from "@/components/MobileNav";

const links = [
  { href: "/roles", label: "Roles" },
  { href: "/twins", label: "Path Twins" },
  { href: "/explore", label: "Explore" },
];

function setup() {
  render(
    <MobileNav links={links}>
      <button type="button">Sign out</button>
    </MobileNav>,
  );
  return screen.getByRole("button", { name: "Menu" });
}

describe("MobileNav", () => {
  it("opens an opaque dialog sheet and reflects aria-expanded", () => {
    const toggle = setup();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: "Site menu" });
    expect(dialog.className).toMatch(/\bbg-background\b/);
    expect(dialog.className).not.toMatch(/backdrop|blur/);
    expect(screen.getByRole("link", { name: "Path Twins" })).toHaveAttribute("href", "/twins");
    // focus moves into the sheet
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveFocus();
  });

  it("closes on Escape and returns focus to the toggle", () => {
    const toggle = setup();
    fireEvent.click(toggle);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });

  it("traps focus: Tab from the last item wraps to the first and Shift+Tab wraps back", () => {
    const toggle = setup();
    fireEvent.click(toggle);
    const close = screen.getByRole("button", { name: "Close menu" });
    const last = screen.getByRole("button", { name: "Sign out" });
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  it("closes when a nav link is followed", () => {
    const toggle = setup();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("link", { name: "Roles" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
