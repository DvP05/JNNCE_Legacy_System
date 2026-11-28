import { render, screen } from "@testing-library/react";
import { PatternList } from "@/components/PatternList";

const rows = [{ key: "a", name: "Alpha", people: 6, share: 0.6 }];

describe("PatternList", () => {
  it("shows the withheld-rows line when hidden > 0", () => {
    render(<PatternList title="Courses" rows={rows} hidden={2} />);
    expect(
      screen.getByText("+ 2 more, each shared by fewer than 5 seniors"),
    ).toBeInTheDocument();
  });

  it("shows no withheld line when hidden is 0", () => {
    render(<PatternList title="Courses" rows={rows} hidden={0} />);
    expect(screen.queryByText(/more, each shared/)).not.toBeInTheDocument();
  });

  it("still renders title and line when all rows are hidden", () => {
    render(<PatternList title="Skills" rows={[]} hidden={3} />);
    expect(screen.getByText("Skills")).toBeInTheDocument();
    expect(
      screen.getByText("+ 3 more, each shared by fewer than 5 seniors"),
    ).toBeInTheDocument();
  });

  it("renders nothing when empty and nothing hidden", () => {
    const { container } = render(<PatternList title="Skills" rows={[]} hidden={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});
