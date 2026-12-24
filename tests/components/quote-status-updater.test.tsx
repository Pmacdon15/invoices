import "./helpers-forms/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteStatusUpdater } from "@/components/quote-status-updater";

const m = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock("@/mutations/quotes", () => ({
  useUpdateQuoteStatus: () => m,
}));

beforeEach(() => {
  m.mutate.mockReset();
  m.isPending = false;
});

describe("QuoteStatusUpdater", () => {
  it("shows the current status and saves a new one", async () => {
    const user = userEvent.setup();
    render(<QuoteStatusUpdater quoteId="quo-1" currentStatus="draft" />);

    const select = screen.getByRole("combobox", { name: "Quote status" });
    expect(select).toHaveTextContent("Draft");
    await user.click(select);
    await user.click(screen.getByRole("option", { name: "Accepted" }));

    expect(m.mutate).toHaveBeenCalledWith({ id: "quo-1", status: "accepted" });
  });

  it("is disabled while an update is in flight", () => {
    m.isPending = true;
    render(<QuoteStatusUpdater quoteId="quo-1" currentStatus="sent" />);
    expect(screen.getByRole("combobox")).toBeDisabled();
  });

  it("renders a read-only Converted badge when status is converted", () => {
    render(<QuoteStatusUpdater quoteId="quo-1" currentStatus="converted" />);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByText("Converted")).toBeInTheDocument();
  });
});
