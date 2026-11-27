import { render, screen } from "@testing-library/react";
import { SuppressedNotice } from "@/components/SuppressedNotice";

describe("SuppressedNotice", () => {
  it("explains the k-anonymity threshold", () => {
    render(<SuppressedNotice cohortSize={3} kMin={5} />);
    expect(
      screen.getByText(
        "Only 3 people so far: we show patterns once at least 5 seniors share this path."
      )
    ).toBeInTheDocument();
  });

  it("has a distinct message when nobody is on the path", () => {
    render(<SuppressedNotice cohortSize={0} kMin={5} />);
    expect(screen.getByText("No seniors on this path yet.")).toBeInTheDocument();
  });
});
