import "../helpers-forms/dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { QuotesManagement } from "@/components/management/quotes-management";
import type {
  Customer,
  PaginatedValue,
  Product,
  Quote,
  Result,
} from "@/dal/types";
import {
  customer,
  fail,
  ok,
  page,
  product,
  quote,
} from "../helpers-forms/fixtures";
import { applyOptimistic } from "../helpers-forms/optimistic";

type SetOptimistic = (a: unknown) => void;
const captured = vi.hoisted(() => ({
  set: null as null | SetOptimistic,
  add: null as null | ((q: unknown) => void),
  dialogProps: null as null | Record<string, unknown>,
}));

vi.mock("@/components/create-quote-dialog", () => ({
  CreateQuoteDialog: (p: {
    customersPromise: unknown;
    productsPromise: unknown;
    onOptimistic: (q: unknown) => void;
  }) => {
    captured.add = p.onOptimistic;
    captured.dialogProps = p;
    return null;
  },
}));
vi.mock("@/components/tables/quotes-table", () => ({
  QuotesTable: (p: {
    data: Quote[];
    totalPages: number;
    currentPage: number;
    totalCount: number;
    statusFilter?: string;
    onClearFilter?: () => void;
    setOptimistic: SetOptimistic;
  }) => {
    captured.set = p.setOptimistic;
    return (
      <div>
        <p>
          {p.totalCount} total, page {p.currentPage}/{p.totalPages}
        </p>
        {p.statusFilter && p.statusFilter !== "all" && p.onClearFilter && (
          <button type="button" onClick={p.onClearFilter}>
            Clear filter
          </button>
        )}
        <ul>
          {p.data.map((x) => (
            <li key={x.id}>
              {x.id}:{x.status}
            </li>
          ))}
        </ul>
      </div>
    );
  },
}));

const draft = quote({ id: "quo-draft", status: "draft" });
const sent = quote({ id: "quo-sent", status: "sent" });
const accepted = quote({ id: "quo-accepted", status: "accepted" });
const declined = quote({ id: "quo-declined", status: "declined" });
const converted = quote({ id: "quo-converted", status: "converted" });

const customers = ok(page<Customer>([customer()]));
const products = ok(page<Product>([product()]));

async function renderIt(promise: Promise<Result<PaginatedValue<Quote>>>) {
  await act(async () => {
    render(
      <Suspense>
        <QuotesManagement
          quotesPromise={promise}
          customersPromise={customers}
          productsPromise={products}
        />
      </Suspense>,
    );
  });
}

const rows = () =>
  screen.queryAllByRole("listitem").map((li) => li.textContent);

describe("QuotesManagement", () => {
  it("shows the load error", async () => {
    await renderIt(fail("db down"));
    expect(screen.getByText("Error: db down")).toBeInTheDocument();
  });

  it("passes the page to the table and the lookups to the dialog", async () => {
    await renderIt(
      ok(page([draft, sent], { currentPage: 2, totalPages: 4, totalCount: 7 })),
    );
    expect(
      screen.getByText("Managing your quotes and estimates."),
    ).toBeInTheDocument();
    expect(screen.getByText("7 total, page 2/4")).toBeInTheDocument();
    expect(rows()).toEqual(["quo-draft:draft", "quo-sent:sent"]);
    expect(captured.dialogProps).toMatchObject({
      customersPromise: customers,
      productsPromise: products,
    });
  });

  it("falls back to page 1 of 1 and zero quotes", async () => {
    await renderIt(ok({ data: [] } as unknown as PaginatedValue<Quote>));
    expect(screen.getByText("0 total, page 1/1")).toBeInTheDocument();
  });

  it("filters the table by status and clears filter", async () => {
    const user = userEvent.setup();
    await renderIt(ok(page([draft, sent, accepted, declined, converted])));

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Accepted" }));
    expect(rows()).toEqual(["quo-accepted:accepted"]);

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Converted" }));
    expect(rows()).toEqual(["quo-converted:converted"]);

    await user.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(rows()).toEqual([
      "quo-draft:draft",
      "quo-sent:sent",
      "quo-accepted:accepted",
      "quo-declined:declined",
      "quo-converted:converted",
    ]);
  });

  it("filters the table to expired quotes, which are still sent", async () => {
    const user = userEvent.setup();
    const expired = quote({ id: "quo-expired", status: "sent", expired: true });
    await renderIt(ok(page([draft, sent, expired, accepted])));

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Expired" }));
    expect(rows()).toEqual(["quo-expired:sent"]);

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Sent" }));
    expect(rows()).toEqual(["quo-sent:sent", "quo-expired:sent"]);
  });

  it("adds a new quote to the top optimistically", async () => {
    await renderIt(ok(page([draft])));
    await applyOptimistic((q: Quote) => captured.add?.(q), sent);
    expect(rows()).toEqual(["quo-sent:sent", "quo-draft:draft"]);
    expect(screen.getByText("2 total, page 1/1")).toBeInTheDocument();
  });

  it("removes a deleted quote optimistically", async () => {
    await renderIt(ok(page([draft, sent])));
    await applyOptimistic(captured.set as SetOptimistic, {
      type: "delete",
      payload: draft.id,
    });
    expect(rows()).toEqual(["quo-sent:sent"]);
    expect(screen.getByText("1 total, page 1/1")).toBeInTheDocument();
  });

  it("ignores an unknown optimistic action", async () => {
    await renderIt(ok(page([draft])));
    await applyOptimistic(captured.set as SetOptimistic, { type: "noop" });
    expect(rows()).toEqual(["quo-draft:draft"]);
  });
});
