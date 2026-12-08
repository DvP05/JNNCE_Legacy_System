import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { THEME_BOOTSTRAP, THEME_KEY } from "@/lib/theme";
import { mockMatchMedia } from "./helpers";

describe("ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    mockMatchMedia({ dark: false });
  });

  it("cycles system → light → dark → system and persists the choice", () => {
    render(<ThemeToggle />);
    const btn = screen.getByRole("button", { name: "Theme: System" });
    fireEvent.click(btn);
    expect(screen.getByRole("button", { name: "Theme: Light" })).toBeInTheDocument();
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");

    fireEvent.click(btn);
    expect(screen.getByRole("button", { name: "Theme: Dark" })).toBeInTheDocument();
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");

    fireEvent.click(btn);
    expect(screen.getByRole("button", { name: "Theme: System" })).toBeInTheDocument();
    expect(localStorage.getItem(THEME_KEY)).toBe("system");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("announces the new theme in a polite live region after a change", () => {
    const { container } = render(<ThemeToggle />);
    const status = container.querySelector("[data-theme-announcer]")!;
    expect(status).toHaveAttribute("aria-live", "polite");
    // no status role: it would add a status landmark to every page
    expect(screen.queryByRole("status")).toBeNull();
    expect(status).toHaveTextContent("");
    fireEvent.click(screen.getByRole("button"));
    expect(status).toHaveTextContent("Theme: Light");
    fireEvent.click(screen.getByRole("button"));
    expect(status).toHaveTextContent("Theme: Dark");
  });

  it("compact mode hides the prefix visually below lg but keeps it in the accessible name", () => {
    render(<ThemeToggle compact />);
    const btn = screen.getByRole("button", { name: "Theme: System" });
    const prefix = Array.from(btn.querySelectorAll("span")).find((s) => s.textContent === "Theme:");
    expect(prefix).toHaveClass("max-lg:sr-only");
  });

  it("reads the stored choice on mount", () => {
    localStorage.setItem(THEME_KEY, "dark");
    render(<ThemeToggle />);
    expect(screen.getByRole("button", { name: "Theme: Dark" })).toBeInTheDocument();
  });

  it("re-applies the stored theme on mount, in case <html>'s class was reset after the bootstrap", () => {
    localStorage.setItem(THEME_KEY, "dark");
    document.documentElement.className = "font-vars"; // a client re-render of <html> drops `dark`
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).toHaveClass("font-vars");
  });

  it("system mode follows prefers-color-scheme", () => {
    mockMatchMedia({ dark: true });
    localStorage.setItem(THEME_KEY, "light");
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button")); // → dark
    fireEvent.click(screen.getByRole("button")); // → system (OS is dark)
    expect(document.documentElement).toHaveClass("dark");
  });

  it("survives a throwing localStorage", () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("quota");
    };
    try {
      render(<ThemeToggle />);
      fireEvent.click(screen.getByRole("button"));
      expect(screen.getByRole("button", { name: "Theme: Light" })).toBeInTheDocument();
    } finally {
      Storage.prototype.setItem = orig;
    }
  });

  it("bootstrap script applies the stored theme before paint", () => {
    localStorage.setItem(THEME_KEY, "dark");
    new Function(THEME_BOOTSTRAP)();
    expect(document.documentElement).toHaveClass("dark");
    localStorage.setItem(THEME_KEY, "light");
    new Function(THEME_BOOTSTRAP)();
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
