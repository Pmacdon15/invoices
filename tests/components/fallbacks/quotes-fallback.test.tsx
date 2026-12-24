import "../helpers/dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import QuotesFallback from "@/components/fallbacks/quotes-fallback";

describe("QuotesFallback", () => {
  it("shows a spinner, status filter, disabled action, and placeholder counts", () => {
    render(<QuotesFallback />);
    expect(
      screen.getByText("Managing your quotes and estimates."),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveTextContent("All Statuses");
    expect(screen.getByRole("button", { name: "Create Quote" })).toBeDisabled();
    expect(screen.getByText("Loading quotes...")).toBeInTheDocument();
    expect(screen.getByText("Total Quotes: --")).toBeInTheDocument();
    expect(screen.getByText("Page -- of --")).toBeInTheDocument();
  });
});
