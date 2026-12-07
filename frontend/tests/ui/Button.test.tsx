import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/Button";

describe("Button", () => {
  it("renders a primary button with ink background and the path dot", () => {
    render(<Button>Find my twins</Button>);
    const btn = screen.getByRole("button", { name: "Find my twins" });
    expect(btn).toHaveAttribute("type", "button");
    expect(btn.className).toMatch(/\bbg-ink\b/);
    expect(btn.className).toMatch(/\btext-paper\b/);
    expect(btn.className).toMatch(/\bmin-h-11\b/);
    expect(btn.className).toMatch(/\brounded-md\b/);
    // decorative dot is hidden from assistive tech, so the name stays the label
    const dot = btn.querySelector("[data-dot]")!;
    expect(dot).toHaveAttribute("aria-hidden", "true");
    // out of flow: no reserved space, the resting label stays centred
    expect(dot.className).toMatch(/\babsolute\b/);
    expect(btn.className).toMatch(/\brelative\b/);
  });

  it.each([
    ["secondary", /\bborder-ink\b/],
    ["ghost", /\bbg-transparent\b/],
    ["danger", /\bbg-danger\b/],
  ] as const)("renders the %s variant", (variant, cls) => {
    render(<Button variant={variant}>Go</Button>);
    const btn = screen.getByRole("button", { name: "Go" });
    expect(btn.className).toMatch(cls);
    expect(btn.querySelector("[data-dot]")).toBeNull();
  });

  it("supports the lg size", () => {
    render(<Button size="lg">Big</Button>);
    expect(screen.getByRole("button", { name: "Big" }).className).toMatch(/\bmin-h-12\b/);
  });

  it("renders a link when given href and stays keyboard focusable", () => {
    render(<Button href="/roles">Browse roles</Button>);
    const link = screen.getByRole("link", { name: "Browse roles" });
    expect(link).toHaveAttribute("href", "/roles");
    link.focus();
    expect(link).toHaveFocus();
  });

  it("is focusable as a button and respects type=submit", () => {
    render(<Button type="submit">Save</Button>);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toHaveAttribute("type", "submit");
    btn.focus();
    expect(btn).toHaveFocus();
  });
});
