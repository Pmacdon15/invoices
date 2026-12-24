import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { QuotesTable } from "@/components/tables/quotes-table";
import { quote } from "../helpers-forms/fixtures";

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    ViewTransition: ({ children }: { children: React.ReactNode }) => children,
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/quotes",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/buttons/delete-quote-button", () => ({
  default: ({
    rowId,
    setOptimisticQuotes,
  }: {
    rowId: string;
    setOptimisticQuotes: (id: string) => void;
  }) => (
    <button type="button" onClick={() => setOptimisticQuotes(rowId)}>
      Delete {rowId}
    </button>
  ),
}));
vi.mock("@/components/buttons/convert-quote-button", () => ({
  ConvertQuoteButton: ({
    quoteId,
    disabled,
  }: {
    quoteId: string;
    disabled?: boolean;
  }) => (
    <button type="button" disabled={disabled}>
      Convert {quoteId}
    </button>
  ),
}));

const saved = quote({ status: "accepted", total: 1234.5 });
const pending = quote({
  id: "opt-abcdef12-0000",
  customer: undefined,
  created_at: "",
  status: "draft",
  total: 10,
});

describe("QuotesTable", () => {
  it("shows a guided empty state with a Create Quote link when empty", () => {
    render(
      <QuotesTable
        data={[]}
        totalPages={1}
        currentPage={1}
        totalCount={0}
        setOptimistic={vi.fn()}
      />,
    );
    expect(screen.getByText("No quotes yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create Quote" })).toHaveAttribute(
      "href",
      "/quotes/new",
    );
  });

  it("renders a custom emptyAction when provided", () => {
    render(
      <QuotesTable
        data={[]}
        totalPages={1}
        currentPage={1}
        totalCount={0}
        emptyAction={<button type="button">Custom CTA</button>}
        setOptimistic={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Custom CTA" }),
    ).toBeInTheDocument();
  });

  it("offers to clear the filter when no quotes match a status filter", async () => {
    const user = userEvent.setup();
    const onClearFilter = vi.fn();
    render(
      <QuotesTable
        data={[]}
        totalPages={1}
        currentPage={1}
        totalCount={3}
        statusFilter="expired"
        onClearFilter={onClearFilter}
        setOptimistic={vi.fn()}
      />,
    );
    expect(screen.getByText("No expired quotes found")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(onClearFilter).toHaveBeenCalledOnce();
  });

  it("lists a saved quote with links, date, total, status and convert button", () => {
    render(
      <QuotesTable
        data={[saved]}
        totalPages={4}
        currentPage={2}
        totalCount={31}
        setOptimistic={vi.fn()}
      />,
    );
    const link = screen.getByRole("link", { name: "#77777777" });
    expect(link).toHaveAttribute("href", `/quotes/${saved.id}`);
    expect(link).not.toHaveClass("opacity-50");
    expect(screen.queryByText("Saving...")).not.toBeInTheDocument();
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByText("billing@acme.com")).toBeInTheDocument();
    expect(
      screen.getByText(new Date(saved.created_at).toLocaleDateString()),
    ).toBeInTheDocument();
    expect(screen.getByText("$1,234.50")).toBeInTheDocument();
    expect(screen.getByText("accepted")).toHaveAttribute(
      "data-variant",
      "default",
    );
    expect(screen.getByText("No expiry")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Convert ${saved.id}` }),
    ).toBeEnabled();
    expect(screen.getByText("Total Quotes: 31")).toBeInTheDocument();
    expect(screen.getAllByText("Page 2 of 4")).toHaveLength(2);
  });

  it("shows the quote number, valid_until date, and View Invoice link when converted", () => {
    render(
      <QuotesTable
        data={[
          quote({
            quote_number: 42,
            quote_prefix: "QUO",
            valid_until: "2026-02-14",
            status: "converted",
            converted_invoice_id: "inv-99",
          }),
        ]}
        totalPages={1}
        currentPage={1}
        totalCount={1}
        setOptimistic={vi.fn()}
      />,
    );
    expect(screen.getByRole("link", { name: "QUO-0042" })).toHaveAttribute(
      "href",
      `/quotes/${saved.id}`,
    );
    expect(screen.getByText("Feb 14, 2026")).toBeInTheDocument();
    expect(screen.getByText("converted")).toHaveAttribute(
      "data-variant",
      "default",
    );
    expect(screen.getByRole("link", { name: "View Invoice" })).toHaveAttribute(
      "href",
      "/invoices/inv-99",
    );
    expect(
      screen.queryByRole("button", { name: /Convert/ }),
    ).not.toBeInTheDocument();
  });

  it("shows an expired sent quote and declined quote as destructive badges", () => {
    render(
      <QuotesTable
        data={[
          quote({ status: "sent", expired: true }),
          quote({ id: "44444444-0000", status: "sent", expired: false }),
          quote({ id: "55555555-0000", status: "declined" }),
        ]}
        totalPages={1}
        currentPage={1}
        totalCount={3}
        setOptimistic={vi.fn()}
      />,
    );
    expect(screen.getByText("expired")).toHaveAttribute(
      "data-variant",
      "destructive",
    );
    expect(screen.getByText("declined")).toHaveAttribute(
      "data-variant",
      "destructive",
    );
    expect(screen.getByText("sent")).toHaveAttribute(
      "data-variant",
      "secondary",
    );
  });

  it("marks an optimistic quote as saving and disables convert button", () => {
    render(
      <QuotesTable
        data={[pending]}
        totalPages={1}
        currentPage={1}
        totalCount={1}
        setOptimistic={vi.fn()}
      />,
    );
    const link = screen.getByRole("link", { name: "#opt-abcd" });
    expect(link).toHaveAttribute("href", "#");
    expect(link).toHaveClass("opacity-50");
    expect(screen.getByText("Saving...")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("draft")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Convert ${pending.id}` }),
    ).toBeDisabled();
  });

  it("deletes optimistically", async () => {
    const user = userEvent.setup();
    const setOptimistic = vi.fn();
    render(
      <QuotesTable
        data={[saved]}
        totalPages={1}
        currentPage={1}
        totalCount={1}
        setOptimistic={setOptimistic}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: `Delete ${saved.id}` }),
    );
    expect(setOptimistic).toHaveBeenCalledWith({
      type: "delete",
      payload: saved.id,
    });
  });
});
