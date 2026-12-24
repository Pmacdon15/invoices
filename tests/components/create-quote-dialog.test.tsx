import "./helpers-forms/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CreateQuoteDialog } from "@/components/create-quote-dialog";
import { customer, ok, page, product, quote } from "./helpers-forms/fixtures";

const created = quote();
const formProps = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));
vi.mock("@/components/forms/quote-form", () => ({
  QuoteForm: (props: {
    isModal: boolean;
    onOptimistic: (q: unknown) => void;
  }) => {
    formProps.current = props;
    return (
      <button type="button" onClick={() => props.onOptimistic(created)}>
        Fake create
      </button>
    );
  },
}));

describe("CreateQuoteDialog", () => {
  it("passes the data to the form, hands the quote up and closes", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    const customersPromise = ok(page([customer()]));
    const productsPromise = ok(page([product()]));
    render(
      <CreateQuoteDialog
        customersPromise={customersPromise}
        productsPromise={productsPromise}
        onOptimistic={onOptimistic}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Create Quote/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Create New Quote");
    expect(formProps.current).toMatchObject({
      isModal: true,
      customersPromise,
      productsPromise,
    });

    await user.click(screen.getByRole("button", { name: "Fake create" }));
    expect(onOptimistic).toHaveBeenCalledWith(created);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
