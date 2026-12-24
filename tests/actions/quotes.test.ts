import { errAsync, okAsync } from "neverthrow";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateTag: vi.fn(),
  redirect: vi.fn(),
  createQuoteDal: vi.fn(),
  updateQuoteDal: vi.fn(),
  updateQuoteStatusDal: vi.fn(),
  deleteQuoteDal: vi.fn(),
  sendQuoteDal: vi.fn(),
  convertQuoteToInvoiceDal: vi.fn(),
}));

vi.mock("next/cache", () => ({ updateTag: mocks.updateTag }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/dal/quotes", () => ({
  createQuoteDal: mocks.createQuoteDal,
  updateQuoteDal: mocks.updateQuoteDal,
  updateQuoteStatusDal: mocks.updateQuoteStatusDal,
  deleteQuoteDal: mocks.deleteQuoteDal,
  sendQuoteDal: mocks.sendQuoteDal,
  convertQuoteToInvoiceDal: mocks.convertQuoteToInvoiceDal,
}));

import {
  convertQuoteToInvoiceAction,
  createQuoteAction,
  deleteQuoteAction,
  sendQuoteAction,
  updateQuoteAction,
  updateQuoteStatusAction,
} from "@/actions/quotes";

const quoteRecord = { id: "quo-1", org_id: "org_1" };
const convertedRecord = {
  quote: { id: "quo-1", org_id: "org_1" },
  invoice: { id: "inv-1", org_id: "org_1" },
};
const quoteInput = { customer_id: "c", status: "draft", items: [] };

type Case = {
  name: string;
  run: () => Promise<unknown>;
  dal: keyof typeof mocks;
  dalArgs: unknown[];
  record: unknown;
  tags: string[];
};

const cases: Case[] = [
  {
    name: "createQuoteAction",
    run: () => createQuoteAction(quoteInput as never),
    dal: "createQuoteDal",
    dalArgs: [quoteInput],
    record: quoteRecord,
    tags: ["quotes-org_1"],
  },
  {
    name: "updateQuoteAction",
    run: () => updateQuoteAction({ ...quoteInput, id: "quo-1" } as never),
    dal: "updateQuoteDal",
    dalArgs: [{ ...quoteInput, id: "quo-1" }],
    record: quoteRecord,
    tags: ["quotes-org_1", "quote-quo-1"],
  },
  {
    name: "updateQuoteStatusAction",
    run: () => updateQuoteStatusAction("quo-1", "accepted"),
    dal: "updateQuoteStatusDal",
    dalArgs: ["quo-1", "accepted"],
    record: quoteRecord,
    tags: ["quotes-org_1", "quote-quo-1"],
  },
  {
    name: "deleteQuoteAction",
    run: () => deleteQuoteAction("quo-1"),
    dal: "deleteQuoteDal",
    dalArgs: ["quo-1"],
    record: quoteRecord,
    tags: ["quotes-org_1", "quote-quo-1"],
  },
  {
    name: "sendQuoteAction",
    run: () => sendQuoteAction("quo-1"),
    dal: "sendQuoteDal",
    dalArgs: ["quo-1"],
    record: quoteRecord,
    tags: ["quotes-org_1", "quote-quo-1"],
  },
  {
    name: "convertQuoteToInvoiceAction",
    run: () => convertQuoteToInvoiceAction("quo-1", "2026-12-31"),
    dal: "convertQuoteToInvoiceDal",
    dalArgs: ["quo-1", "2026-12-31"],
    record: convertedRecord,
    tags: ["quotes-org_1", "quote-quo-1", "invoices-org_1", "stats-org_1"],
  },
];

describe.each(cases)("$name", ({ run, dal, dalArgs, record, tags }) => {
  const dalMock = mocks[dal];

  beforeEach(() => {
    mocks.updateTag.mockReset();
    mocks.redirect.mockReset();
  });

  it("returns the record and invalidates its cache tags", async () => {
    dalMock.mockResolvedValue(okAsync(record));

    await expect(run()).resolves.toEqual({ data: record });

    expect(dalMock).toHaveBeenCalledWith(...dalArgs);
    expect(mocks.updateTag.mock.calls.map(([tag]) => tag)).toEqual(tags);
  });

  it("returns the DAL error as a message and leaves the cache alone", async () => {
    dalMock.mockResolvedValue(errAsync({ reason: "Failed to verify limits" }));

    await expect(run()).resolves.toEqual({
      message: "Failed to verify limits",
    });
    expect(mocks.updateTag).not.toHaveBeenCalled();
  });

  it("returns validation errors to the form", async () => {
    const errors = { properties: { items: { errors: ["Required"] } } };
    dalMock.mockResolvedValue(
      errAsync({ reason: "Validation failed", errors }),
    );

    await expect(run()).resolves.toEqual({
      message: "Data validation on submitted data has failed",
      errors,
    });
  });

  it("redirects home when the caller is not authorized", async () => {
    dalMock.mockResolvedValue(errAsync({ reason: "Not authorized" }));

    await run();

    expect(mocks.redirect).toHaveBeenCalledWith("/");
    expect(mocks.updateTag).not.toHaveBeenCalled();
  });
});
