import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Letters } from "@/components/Letters";
import type { ReaderLetters } from "@/lib/api";

const data: ReaderLetters = {
  letters: [
    { id: 1, open_semester: 3, body: "Line one\nLine two <b>x</b>", byline: "A CSE senior, Class of 2023" },
    { id: 2, open_semester: 1, body: "Second", byline: "Asha K" },
  ],
  teaser: "More letters from seniors open in later semesters.",
  note: null,
};

describe("Letters", () => {
  it("shows the opening semester, byline and body for each letter", () => {
    render(<Letters data={data} />);
    expect(screen.getByRole("heading", { name: "Letters from seniors" })).toBeInTheDocument();
    expect(screen.getByText("Opens in Sem 3")).toBeInTheDocument();
    expect(screen.getByText("Opens in Sem 1")).toBeInTheDocument();
    expect(screen.getByText("A CSE senior, Class of 2023")).toBeInTheDocument();
    expect(screen.getByText("Asha K")).toBeInTheDocument();
  });

  it("renders the body as plain text with line breaks preserved, never as HTML", () => {
    const { container } = render(<Letters data={data} />);
    const body = screen.getByText(/Line one/);
    expect(body.textContent).toBe("Line one\nLine two <b>x</b>");
    expect(body.className).toMatch(/whitespace-pre-line|whitespace-pre-wrap/);
    expect(container.querySelector("b")).toBeNull();
  });

  it("prints the teaser exactly as sent", () => {
    render(<Letters data={data} />);
    expect(screen.getByText("More letters from seniors open in later semesters.")).toBeInTheDocument();
  });

  it("prints the note exactly as sent when there are no letters", () => {
    const note = "Seniors leave letters for juniors; sign in as a student to read them.";
    render(<Letters data={{ letters: [], teaser: null, note }} />);
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it("renders nothing when there is nothing to say", () => {
    const { container } = render(
      <Letters data={{ letters: [], teaser: null, note: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
