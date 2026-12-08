import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "@/components/ui/Field";

describe("Field", () => {
  it("labels the input and wires hint + error into aria-describedby", () => {
    render(<Field label="Email" hint="Use your college email" error="Enter an email" name="email" />);
    const input = screen.getByRole("textbox", { name: "Email" });
    const ids = (input.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids).toHaveLength(2);
    expect(document.getElementById(ids[0])).toHaveTextContent("Use your college email");
    expect(document.getElementById(ids[1])).toHaveTextContent("Enter an email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter an email");
  });

  it("omits aria-describedby when there is no hint or error", () => {
    render(<Field label="Name" />);
    const input = screen.getByRole("textbox", { name: "Name" });
    expect(input).not.toHaveAttribute("aria-describedby");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("renders a textarea and a select", () => {
    render(
      <>
        <Field as="textarea" label="Story" hint="Two lines is enough" />
        <Field as="select" label="Year">
          <option>2024</option>
        </Field>
      </>,
    );
    const ta = screen.getByRole("textbox", { name: "Story" });
    expect(ta.tagName).toBe("TEXTAREA");
    expect(document.getElementById(ta.getAttribute("aria-describedby")!)).toHaveTextContent(
      "Two lines is enough",
    );
    expect(screen.getByRole("combobox", { name: "Year" }).tagName).toBe("SELECT");
  });
});
