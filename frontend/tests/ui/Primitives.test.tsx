import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { FileLabel } from "@/components/ui/FileLabel";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";

describe("static primitives", () => {
  it("Eyebrow and FileLabel are plain mono text, never pills", () => {
    render(
      <>
        <Eyebrow>02 — How it works</Eyebrow>
        <FileLabel parts={["File 07", "ML Engineer", "N=11"]} />
      </>,
    );
    const eb = screen.getByText("02 — How it works");
    expect(eb.className).toMatch(/font-mono/);
    expect(eb.className).not.toMatch(/rounded|border|bg-/);
    const fl = screen.getByText("File 07 · ML Engineer · N=11");
    expect(fl.className).toMatch(/font-mono/);
    expect(fl.className).toMatch(/uppercase/);
  });

  it("PageHeader renders eyebrow, a display h1, description and actions", () => {
    render(
      <PageHeader eyebrow="Roles" title="Where seniors went" description="Real paths." actions={<a href="/twins">Find twins</a>} />,
    );
    const h1 = screen.getByRole("heading", { level: 1, name: "Where seniors went" });
    expect(h1.className).toMatch(/font-display/);
    expect(screen.getByText("Real paths.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find twins" })).toBeInTheDocument();
  });

  it("EmptyState has one display line, one sentence and a verb-first action", () => {
    render(<EmptyState title="No twins yet" body="Add your interests to find seniors like you." action={{ label: "Add interests", href: "/twins" }} />);
    expect(screen.getByRole("heading", { name: "No twins yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add interests" })).toHaveAttribute("href", "/twins");
  });

  it("Card has a 10px radius, a rule border and an optional file label row", () => {
    render(<Card label={<FileLabel parts={["File 01"]} />}>Body</Card>);
    const card = screen.getByText("Body").closest("[data-card]")!;
    expect(card.className).toMatch(/rounded-lg/);
    expect(card.className).toMatch(/border-rule/);
    expect(screen.getByText("File 01")).toBeInTheDocument();
  });

  it("Stat shows a display number and a mono label", () => {
    render(<Stat value="42" label="Seniors on file" />);
    expect(screen.getByText("42").className).toMatch(/font-display/);
    expect(screen.getByText("Seniors on file").className).toMatch(/font-mono/);
  });

  it("Badge renders status tones", () => {
    render(<Badge tone="success">Verified</Badge>);
    expect(screen.getByText("Verified").closest("[data-tone]")).toHaveAttribute("data-tone", "success");
  });
});
