import { render, screen } from "@testing-library/react";
import { TwinsResults } from "@/components/TwinsResults";
import type { Twin, TwinsResult } from "@/lib/api";

const twin = (i: number): Twin => ({
  label: `Twin ${i}`,
  person_id: i,
  batch_year: 2024,
  similarity: 0.5,
  shared: ["Python"],
  next_steps: [],
  outcomes: [],
});

const base: TwinsResult = {
  semester: 5,
  matched_items: [],
  unknown_items: [],
  twins: [twin(1), twin(2)],
  outcome_distribution: null,
  neighbourhood: null,
  suppressed: true,
};

describe("TwinsResults", () => {
  it("shows cards and a digit-free notice when suppressed", () => {
    render(<TwinsResults result={base} />);
    expect(screen.getAllByTestId("twin-card")).toHaveLength(2);
    const notice = screen.getByText(
      "Not enough similar seniors yet to show where people like you ended up.",
    );
    expect(notice.textContent).not.toMatch(/\d/);
  });

  it("titles the distribution with the neighbourhood size", () => {
    render(
      <TwinsResults
        result={{
          ...base,
          suppressed: false,
          neighbourhood: 20,
          outcome_distribution: { "ML Engineer": 10, "Data Analyst": 5 },
        }}
      />,
    );
    expect(screen.getByText("Where 20 similar seniors ended up")).toBeInTheDocument();
    expect(screen.getByText("ML Engineer")).toBeInTheDocument();
  });

  it("lists unknown items", () => {
    render(<TwinsResults result={{ ...base, unknown_items: ["Foo", "Bar"] }} />);
    expect(screen.getByText("Not in our records yet: Foo, Bar")).toBeInTheDocument();
  });
});
