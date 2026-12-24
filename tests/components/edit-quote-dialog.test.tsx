import "./helpers-forms/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EditQuoteDialog } from "@/components/edit-quote-dialog";
import {
  customer,
  fullQuote,
  ok,
  page,
  product,
} from "./helpers-forms/fixtures";

const formProps = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));
vi.mock("@/components/forms/quote-form", () => ({
  QuoteForm: (props: { onOptimistic: () => void }) => {
    formProps.current = props;
    return (
      <button type="button" onClick={() => props.onOptimistic()}>
        Fake update
      </button>
    );
  },
}));

describe("EditQuoteDialog", () => {
  it("opens the form with the quote and closes once saved", async () => {
    const user = userEvent.setup();
    const existing = fullQuote();
    const customersPromise = ok(page([customer()]));
    const productsPromise = ok(page([product()]));
    render(
      <EditQuoteDialog
        quote={existing}
        customersPromise={customersPromise}
        productsPromise={productsPromise}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Edit Quote");
    expect(formProps.current).toMatchObject({
      isModal: true,
      initialData: existing,
      customersPromise,
      productsPromise,
    });

    await user.click(screen.getByRole("button", { name: "Fake update" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders nothing when the quote is already converted", () => {
    const { container } = render(
      <EditQuoteDialog
        quote={fullQuote({ status: "converted" })}
        customersPromise={ok(page([customer()]))}
        productsPromise={ok(page([product()]))}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
