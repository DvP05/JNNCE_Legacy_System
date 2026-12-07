import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExplainerList } from "@/components/ExplainerList";
import type { ExplainerOut } from "@/lib/api";

const mk = (id: number, label: string, body: string): ExplainerOut => ({
  id,
  role_key: "backend-engineer",
  author_label: label,
  author_batch_year: 2022,
  body,
  published_at: "2026-11-02T10:00:00Z",
});

describe("ExplainerList", () => {
  it("titles the section and shows the author label exactly as given", () => {
    render(
      <ExplainerList
        roleName="Backend Engineer"
        items={[mk(1, "A 2022 graduate", "Body one"), mk(2, "Asha Rao", "Body <i>two</i>")]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "A day as a Backend Engineer" }),
    ).toBeInTheDocument();
    expect(screen.getByText("— A 2022 graduate")).toBeInTheDocument();
    expect(screen.getByText("— Asha Rao")).toBeInTheDocument();
    expect(screen.getByText("Body <i>two</i>")).toBeInTheDocument();
  });

  it("renders nothing when empty", () => {
    const { container } = render(<ExplainerList roleName="X" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
