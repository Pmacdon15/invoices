import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CUSTOMER,
  ctxWith,
  customer,
  err,
  fullInvoice,
  fullQuote,
  INVOICE,
  ORG,
  ok,
  PRODUCT,
  product,
  QUOTE,
} from "./helpers";

const mocks = vi.hoisted(() => ({
  convertQuoteToInvoiceDal: vi.fn(),
  createQuoteDal: vi.fn(),
  deleteQuoteDal: vi.fn(),
  getQuoteById: vi.fn(),
  getQuotePdfDal: vi.fn(),
  getQuotes: vi.fn(),
  sendQuoteDal: vi.fn(),
  updateQuoteDal: vi.fn(),
  updateQuoteStatusDal: vi.fn(),
  getInvoiceById: vi.fn(),
  getProductByIdDal: vi.fn(),
  createCustomerDal: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("@/dal/quotes", () => ({
  convertQuoteToInvoiceDal: mocks.convertQuoteToInvoiceDal,
  createQuoteDal: mocks.createQuoteDal,
  deleteQuoteDal: mocks.deleteQuoteDal,
  getQuoteById: mocks.getQuoteById,
  getQuotePdfDal: mocks.getQuotePdfDal,
  getQuotes: mocks.getQuotes,
  sendQuoteDal: mocks.sendQuoteDal,
  updateQuoteDal: mocks.updateQuoteDal,
  updateQuoteStatusDal: mocks.updateQuoteStatusDal,
}));
vi.mock("@/dal/invoices", () => ({
  getInvoiceById: mocks.getInvoiceById,
}));
vi.mock("@/dal/products", () => ({
  getProductByIdDal: mocks.getProductByIdDal,
}));
vi.mock("@/dal/customers", () => ({
  createCustomerDal: mocks.createCustomerDal,
}));
vi.mock("next/cache", () => ({ revalidateTag: mocks.revalidateTag }));

import {
  convertQuoteToInvoiceTool,
  createQuoteTool,
  deleteQuoteTool,
  getQuotePdfTool,
  getQuoteTool,
  listQuotesTool,
  quoteView,
  sendQuoteTool,
  updateQuoteStatusTool,
  updateQuoteTool,
} from "@/mcp/quote-tools";

const ctx = ctxWith();
const found = (overrides: Record<string, unknown> = {}) => ({
  data: fullQuote(overrides),
  error: null,
});

beforeEach(() => {
  mocks.getQuoteById.mockResolvedValue(found());
  mocks.getInvoiceById.mockResolvedValue({
    data: fullInvoice({ invoice_number: 42, invoice_prefix: "INV" }),
    error: null,
  });
  mocks.getProductByIdDal.mockResolvedValue({ data: product, error: null });
});

describe("quoteView", () => {
  it("computes totals, one-off flags, converted invoice link and app_url", () => {
    const view = quoteView(
      fullQuote({
        quote_number: 12,
        quote_prefix: "QUO",
        total: 200,
        total_override: "200.00",
        tax_rate: null,
        valid_until: "2026-12-15",
        notes: "Valid for 30 days",
        converted_invoice_id: INVOICE,
        items: [
          ...fullQuote().items,
          {
            id: "qi2",
            quote_id: QUOTE,
            product_id: null,
            description: "Call-out",
            quantity: 1,
            unit_price: 75,
            product: null,
          },
        ],
      }) as never,
    );
    expect(view).toMatchObject({
      quote_id: QUOTE,
      quote_number: "QUO-0012",
      subtotal: 175,
      tax_amount: 0,
      tax_rate: 0,
      computed_total: 175,
      total_override: 200,
      total: 200,
      expired: false,
      valid_until: "2026-12-15",
      validity: "Dec 15, 2026",
      notes: "Valid for 30 days",
      converted_invoice_id: INVOICE,
      converted_invoice_url: `https://www.invoicepro.patmac.ca/invoices/${INVOICE}`,
      app_url: `https://www.invoicepro.patmac.ca/quotes/${QUOTE}`,
    });
    expect(view.items[1]).toEqual({
      product_id: null,
      description: "Call-out",
      name: "Call-out",
      one_off: true,
      quantity: 1,
      unit_price: 75,
      amount: 75,
    });

    const minimal = quoteView(
      fullQuote({
        total_override: undefined,
        notes: undefined,
        converted_invoice_id: undefined,
        valid_until: undefined,
        items: [{ id: "q", quote_id: QUOTE, quantity: 1, unit_price: 1 }],
      }) as never,
    );
    expect(minimal.total_override).toBeNull();
    expect(minimal.notes).toBeNull();
    expect(minimal.valid_until).toBeNull();
    expect(minimal.converted_invoice_id).toBeNull();
    expect(minimal.converted_invoice_url).toBeNull();
    expect(minimal.items[0]).toMatchObject({
      product_id: null,
      description: null,
    });
  });
});

describe("list_quotes", () => {
  it("filters by status and search, and pages", async () => {
    mocks.getQuotes.mockResolvedValue({
      data: {
        data: [
          {
            id: QUOTE,
            customer_id: CUSTOMER,
            status: "sent",
            total: "105.00",
            created_at: "2026-11-01T12:00:00Z",
            quote_number: 42,
            quote_prefix: "QUO",
            valid_until: "2026-12-01",
            expired: true,
            converted_invoice_id: null,
            customer,
          },
          {
            id: "x",
            status: "converted",
            total: 1,
            created_at: "2026-11-02T00:00:00Z",
            converted_invoice_id: INVOICE,
          },
        ],
        currentPage: 2,
        totalPages: 3,
        totalCount: 25,
      },
      error: null,
    });
    const result = await listQuotesTool(ctx, {
      status: "sent",
      query: "acme",
      page: 2,
    });
    expect(mocks.getQuotes).toHaveBeenCalledWith(2, "acme", ctx, "sent");
    expect(result.summary).toBe("25 quote(s); page 2 of 3.");
    expect(result.data.quotes).toEqual([
      {
        quote_id: QUOTE,
        quote_number: "QUO-0042",
        customer: {
          customer_id: CUSTOMER,
          name: "Acme Corp",
          email: "billing@acme.test",
        },
        status: "sent",
        expired: true,
        valid_until: "2026-12-01",
        total: 105,
        converted_invoice_id: null,
        created_at: "2026-11-01T12:00:00.000Z",
        app_url: `https://www.invoicepro.patmac.ca/quotes/${QUOTE}`,
      },
      {
        quote_id: "x",
        quote_number: null,
        customer: null,
        status: "converted",
        expired: false,
        valid_until: null,
        total: 1,
        converted_invoice_id: INVOICE,
        created_at: "2026-11-02T00:00:00.000Z",
        app_url: "https://www.invoicepro.patmac.ca/quotes/x",
      },
    ]);
  });

  it("says when nothing matches, and passes errors on", async () => {
    mocks.getQuotes.mockResolvedValue({
      data: { data: [], currentPage: 1, totalPages: 0, totalCount: 0 },
      error: null,
    });
    expect((await listQuotesTool(ctx, { query: "" })).summary).toBe(
      "No quotes match.",
    );
    expect(mocks.getQuotes).toHaveBeenLastCalledWith(
      1,
      undefined,
      ctx,
      undefined,
    );
    mocks.getQuotes.mockResolvedValue({ data: null, error: "No org" });
    expect((await listQuotesTool(ctx, {})).isError).toBe(true);
  });
});

describe("get_quote", () => {
  it("returns the full quote, fresh", async () => {
    const result = await getQuoteTool(ctx, { quote_id: QUOTE });
    expect(mocks.getQuoteById).toHaveBeenCalledWith(QUOTE, ctx, true);
    expect(result.summary).toBe(
      `Quote ${QUOTE}: $105.00 to Acme Corp (draft).`,
    );
    expect(result.data).toMatchObject({
      organization: { org_id: ORG, name: "Pat's Plumbing" },
      can_send: true,
    });
    const noEmail = await getQuoteTool(ctxWith(["stats"]), { quote_id: QUOTE });
    expect(noEmail.data).toMatchObject({ can_send: false });
  });

  it("flags an expired quote", async () => {
    mocks.getQuoteById.mockResolvedValue({
      data: fullQuote({
        status: "sent",
        valid_until: "2026-10-01",
        expired: true,
      }),
      error: null,
    });
    const result = await getQuoteTool(ctx, { quote_id: QUOTE });
    expect(result.summary).toBe(
      `Quote ${QUOTE}: $105.00 to Acme Corp (expired).`,
    );
    expect(result.data).toMatchObject({
      quote: { status: "sent", expired: true },
    });
  });

  it("passes a missing quote error on", async () => {
    mocks.getQuoteById.mockResolvedValue({
      data: null,
      error: "Quote not found",
    });
    expect((await getQuoteTool(ctx, { quote_id: QUOTE })).summary).toBe(
      "Quote not found",
    );
  });
});

describe("create_quote", () => {
  it("needs exactly one of customer_id and new_customer", async () => {
    const items = [{ product_id: PRODUCT }];
    expect((await createQuoteTool(ctx, { items })).summary).toContain(
      "Say who the quote is for",
    );
    expect(
      (
        await createQuoteTool(ctx, {
          items,
          customer_id: CUSTOMER,
          new_customer: { name: "A B", email: "a@b" },
        })
      ).summary,
    ).toBe("Pass customer_id or new_customer, not both.");
    expect(mocks.createQuoteDal).not.toHaveBeenCalled();
  });

  it("uses the product's price unless one is given, and creates a draft quote", async () => {
    mocks.createQuoteDal.mockResolvedValue(ok({ id: QUOTE, org_id: ORG }));
    const result = await createQuoteTool(ctx, {
      customer_id: CUSTOMER,
      items: [
        { product_id: PRODUCT, quantity: 3, description: "  " },
        { product_id: PRODUCT, unit_price: 40, description: "Discounted" },
      ],
      notes: "   ",
    });
    expect(mocks.getProductByIdDal).toHaveBeenCalledTimes(1);
    expect(mocks.createQuoteDal).toHaveBeenCalledWith(
      {
        customer_id: CUSTOMER,
        items: [
          {
            product_id: PRODUCT,
            description: null,
            quantity: 3,
            unit_price: 50,
          },
          {
            product_id: PRODUCT,
            description: "Discounted",
            quantity: 1,
            unit_price: 40,
          },
        ],
        tax_rate: 0,
        status: "draft",
        total_override: null,
        valid_until: null,
        notes: null,
      },
      ctx,
    );
    expect(result.summary).toMatch(
      /^Created quote .*, no expiry\. It hasn't been emailed/,
    );
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quotes-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quote-${QUOTE}`, {
      expire: 0,
    });
  });

  it("sets valid_until from valid_for_days or explicit valid_until, counted from today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-11T15:00:00.000Z"));
    mocks.createQuoteDal.mockResolvedValue(ok({ id: QUOTE, org_id: ORG }));
    mocks.getQuoteById.mockResolvedValue(
      found({ valid_until: "2026-12-11", quote_number: 42 }),
    );
    const items = [{ description: "Flat fee", unit_price: 300 }];

    const result = await createQuoteTool(ctx, {
      customer_id: CUSTOMER,
      items,
      valid_for_days: 30,
    });
    expect(mocks.createQuoteDal.mock.calls[0][0].valid_until).toBe(
      "2026-12-11",
    );
    expect(result.summary).toMatch(
      /^Created quote QUO-0042: .*, valid until Dec 11, 2026\./,
    );
    expect(result.data.quote).toMatchObject({
      quote_number: "QUO-0042",
      valid_until: "2026-12-11",
      validity: "Dec 11, 2026",
    });

    await createQuoteTool(ctx, {
      customer_id: CUSTOMER,
      items,
      valid_until: "2027-02-01",
    });
    expect(mocks.createQuoteDal.mock.calls[1][0].valid_until).toBe(
      "2027-02-01",
    );

    await createQuoteTool(ctx, {
      customer_id: CUSTOMER,
      items,
      valid_until: null,
    });
    expect(mocks.createQuoteDal.mock.calls[2][0].valid_until).toBeNull();

    const both = await createQuoteTool(ctx, {
      customer_id: CUSTOMER,
      items,
      valid_for_days: 14,
      valid_until: null,
    });
    expect(both.summary).toBe("Pass valid_for_days or valid_until, not both.");
    expect(mocks.createQuoteDal).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it("passes status, tax, manual total and notes through", async () => {
    mocks.createQuoteDal.mockResolvedValue(ok({ id: QUOTE, org_id: ORG }));
    await createQuoteTool(ctx, {
      customer_id: CUSTOMER,
      items: [{ description: "Flat fee", unit_price: 300 }],
      tax_rate: 5,
      status: "accepted",
      total_override: 250,
      notes: " Includes warranty ",
    });
    expect(mocks.createQuoteDal).toHaveBeenCalledWith(
      expect.objectContaining({
        tax_rate: 5,
        status: "accepted",
        total_override: 250,
        notes: "Includes warranty",
      }),
      ctx,
    );
  });

  it("explains bad line items before touching anything", async () => {
    const run = (items: object[]) =>
      createQuoteTool(ctx, { customer_id: CUSTOMER, items: items as never });
    expect((await run([{ quantity: 2 }])).summary).toBe(
      "Item 1 needs a product_id, or a description for a one-off item.",
    );
    expect((await run([{ description: "Fee" }])).summary).toBe(
      'Item 1 ("Fee") is a one-off item, so it needs a unit_price.',
    );
    mocks.getProductByIdDal.mockResolvedValue({
      data: null,
      error: "Product not found",
    });
    expect((await run([{ product_id: "nope" }])).summary).toBe(
      "Item 1: Product not found. Check the product_id with list_products.",
    );
    expect(mocks.createQuoteDal).not.toHaveBeenCalled();
  });

  it("adds a new customer first, then creates the quote and invalidates customers & quotes", async () => {
    mocks.createCustomerDal.mockResolvedValue(ok(customer));
    mocks.createQuoteDal.mockResolvedValue(ok({ id: QUOTE, org_id: ORG }));
    const result = await createQuoteTool(ctx, {
      new_customer: { name: "Acme Corp", email: "billing@acme.test" },
      items: [{ product_id: PRODUCT }],
    });
    expect(mocks.createCustomerDal).toHaveBeenCalledWith(
      { name: "Acme Corp", email: "billing@acme.test", status: "active" },
      ctx,
    );
    expect(mocks.createQuoteDal.mock.calls[0][0].customer_id).toBe(CUSTOMER);
    expect(result.summary).toMatch(
      /^Added customer Acme Corp and created quote/,
    );
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`customers-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quotes-${ORG}`, {
      expire: 0,
    });
  });

  it("stops when the new customer or quote cannot be created", async () => {
    mocks.createCustomerDal.mockResolvedValue(
      err({
        reason:
          "Usage limit reached, limit: 4 customers total with your plan. Consider upgrading",
      }),
    );
    const noCustomer = await createQuoteTool(ctx, {
      new_customer: { name: "Acme Corp", email: "billing@acme.test" },
      items: [{ product_id: PRODUCT }],
    });
    expect(noCustomer.isError).toBe(true);
    expect(mocks.createQuoteDal).not.toHaveBeenCalled();

    mocks.createQuoteDal.mockResolvedValue(
      err({ reason: "Customer not found or is disabled" }),
    );
    const failed = await createQuoteTool(ctx, {
      customer_id: CUSTOMER,
      items: [{ product_id: PRODUCT }],
    });
    expect(failed.summary).toBe("Customer not found or is disabled.");
  });
});

describe("update_quote", () => {
  it("keeps what isn't passed", async () => {
    mocks.getQuoteById.mockResolvedValue(
      found({
        total_override: 90,
        notes: "Existing note",
        items: [
          {
            id: "qi2",
            quote_id: QUOTE,
            product_id: null,
            description: "Call-out",
            quantity: "1",
            unit_price: "75.00",
            product: null,
          },
        ],
      }),
    );
    mocks.updateQuoteDal.mockResolvedValue(ok({ id: QUOTE }));
    const result = await updateQuoteTool(ctx, {
      quote_id: QUOTE,
      status: "accepted",
    });
    expect(mocks.updateQuoteDal).toHaveBeenCalledWith(
      {
        id: QUOTE,
        customer_id: CUSTOMER,
        items: [
          {
            product_id: null,
            description: "Call-out",
            quantity: 1,
            unit_price: 75,
          },
        ],
        tax_rate: 5,
        status: "accepted",
        total_override: 90,
        valid_until: null,
        notes: "Existing note",
      },
      ctx,
    );
    expect(result.summary).toContain("Updated quote");
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quotes-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quote-${QUOTE}`, {
      expire: 0,
    });
  });

  it("replaces items, customer, tax, manual total and notes", async () => {
    mocks.getQuoteById.mockResolvedValue(
      found({ tax_rate: null, total_override: 80, notes: "Old" }),
    );
    mocks.updateQuoteDal.mockResolvedValue(ok({ id: QUOTE }));
    await updateQuoteTool(ctx, {
      quote_id: QUOTE,
      customer_id: "other",
      items: [{ description: "Fee", unit_price: 10, quantity: 2 }],
      tax_rate: 13,
      total_override: null,
      notes: " Updated note ",
    });
    expect(mocks.updateQuoteDal).toHaveBeenCalledWith(
      {
        id: QUOTE,
        customer_id: "other",
        items: [
          { product_id: null, description: "Fee", quantity: 2, unit_price: 10 },
        ],
        tax_rate: 13,
        status: "draft",
        total_override: null,
        valid_until: null,
        notes: "Updated note",
      },
      ctx,
    );

    await updateQuoteTool(ctx, { quote_id: QUOTE, notes: null });
    expect(mocks.updateQuoteDal.mock.calls[1][0].notes).toBeNull();

    await updateQuoteTool(ctx, { quote_id: QUOTE, notes: "   " });
    expect(mocks.updateQuoteDal.mock.calls[2][0].notes).toBeNull();
  });

  it("keeps valid_until, or sets it from valid_for_days counted from the quote date", async () => {
    mocks.getQuoteById.mockResolvedValue(
      found({
        valid_until: "2026-11-20",
        quote_number: 7,
        quote_prefix: "ACME",
      }),
    );
    mocks.updateQuoteDal.mockResolvedValue(ok({ id: QUOTE }));

    const kept = await updateQuoteTool(ctx, { quote_id: QUOTE });
    expect(mocks.updateQuoteDal.mock.calls[0][0].valid_until).toBe(
      "2026-11-20",
    );
    expect(kept.summary).toBe(
      "Updated quote ACME-0007: $105.00 to Acme Corp (draft), valid until Nov 20, 2026.",
    );

    await updateQuoteTool(ctx, { quote_id: QUOTE, valid_for_days: 14 });
    // Quote created_at is Nov 1, 2026.
    expect(mocks.updateQuoteDal.mock.calls[1][0].valid_until).toBe(
      "2026-11-15",
    );

    await updateQuoteTool(ctx, { quote_id: QUOTE, valid_until: null });
    expect(mocks.updateQuoteDal.mock.calls[2][0].valid_until).toBeNull();

    await updateQuoteTool(ctx, {
      quote_id: QUOTE,
      valid_until: "2027-01-05",
    });
    expect(mocks.updateQuoteDal.mock.calls[3][0].valid_until).toBe(
      "2027-01-05",
    );

    const both = await updateQuoteTool(ctx, {
      quote_id: QUOTE,
      valid_for_days: 30,
      valid_until: "2027-01-05",
    });
    expect(both.summary).toBe("Pass valid_for_days or valid_until, not both.");
    expect(mocks.updateQuoteDal).toHaveBeenCalledTimes(4);
  });

  it("defaults missing tax_rate, total_override, valid_until and notes", async () => {
    mocks.getQuoteById.mockResolvedValue(
      found({
        tax_rate: undefined,
        total_override: undefined,
        valid_until: undefined,
        notes: undefined,
      }),
    );
    mocks.updateQuoteDal.mockResolvedValue(ok({ id: QUOTE }));
    await updateQuoteTool(ctx, { quote_id: QUOTE });
    expect(mocks.updateQuoteDal.mock.calls[0][0]).toMatchObject({
      tax_rate: 0,
      total_override: null,
      valid_until: null,
      notes: null,
    });
  });

  it("refuses editing an already-converted quote cleanly via DAL and handles bad inputs", async () => {
    mocks.updateQuoteDal.mockResolvedValue(
      err({ reason: "Converted quotes cannot be edited" }),
    );
    const converted = await updateQuoteTool(ctx, { quote_id: QUOTE });
    expect(converted.isError).toBe(true);
    expect(converted.summary).toBe("Converted quotes cannot be edited.");

    expect(
      (await updateQuoteTool(ctx, { quote_id: QUOTE, items: [{}] })).summary,
    ).toContain("needs a product_id");

    mocks.getQuoteById.mockResolvedValue({
      data: null,
      error: "Quote not found",
    });
    expect((await updateQuoteTool(ctx, { quote_id: QUOTE })).isError).toBe(
      true,
    );
  });
});

describe("update_quote_status", () => {
  it("changes the status, invalidates cache, and returns the quote", async () => {
    mocks.updateQuoteStatusDal.mockResolvedValue(ok({ id: QUOTE }));
    mocks.getQuoteById.mockResolvedValue(found({ status: "accepted" }));
    const result = await updateQuoteStatusTool(ctx, {
      quote_id: QUOTE,
      status: "accepted",
    });
    expect(mocks.updateQuoteStatusDal).toHaveBeenCalledWith(
      QUOTE,
      "accepted",
      ctx,
    );
    expect(result.summary).toBe(`Quote ${QUOTE} is now accepted.`);
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quotes-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quote-${QUOTE}`, {
      expire: 0,
    });

    mocks.updateQuoteStatusDal.mockResolvedValue(
      err({ reason: "Db failed to update quote" }),
    );
    expect(
      (
        await updateQuoteStatusTool(ctx, {
          quote_id: QUOTE,
          status: "declined",
        })
      ).isError,
    ).toBe(true);
  });
});

describe("delete_quote", () => {
  it("previews, then deletes only with confirm", async () => {
    const preview = await deleteQuoteTool(ctx, { quote_id: QUOTE });
    expect(preview.data.status).toBe("needs_confirmation");
    expect(preview.data.needs_confirmation).toBe(true);
    expect(preview.summary).toContain("can't be undone");
    expect(mocks.deleteQuoteDal).not.toHaveBeenCalled();

    mocks.deleteQuoteDal.mockResolvedValue(ok({ id: QUOTE }));
    const deleted = await deleteQuoteTool(ctx, {
      quote_id: QUOTE,
      confirm: true,
    });
    expect(deleted.summary).toBe(`Deleted quote ${QUOTE}.`);
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quotes-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quote-${QUOTE}`, {
      expire: 0,
    });

    mocks.deleteQuoteDal.mockResolvedValue(
      err({ reason: "Db failed to delete quote" }),
    );
    expect(
      (await deleteQuoteTool(ctx, { quote_id: QUOTE, confirm: true })).isError,
    ).toBe(true);

    mocks.getQuoteById.mockResolvedValue({
      data: null,
      error: "Quote not found",
    });
    expect((await deleteQuoteTool(ctx, { quote_id: QUOTE })).isError).toBe(
      true,
    );
  });
});

describe("send_quote", () => {
  it("refuses before previewing or sending when the plan lacks send_email", async () => {
    const previewAttempt = await sendQuoteTool(ctxWith(["stats"]), {
      quote_id: QUOTE,
    });
    expect(previewAttempt.isError).toBe(true);
    expect(previewAttempt.data.status).toBe("send_email_not_in_plan");
    expect(mocks.getQuoteById).not.toHaveBeenCalled();
    expect(mocks.sendQuoteDal).not.toHaveBeenCalled();

    const confirmAttempt = await sendQuoteTool(ctxWith(["stats"]), {
      quote_id: QUOTE,
      confirm: true,
    });
    expect(confirmAttempt.data.status).toBe("send_email_not_in_plan");
    expect(mocks.sendQuoteDal).not.toHaveBeenCalled();
  });

  it("previews recipient, quote number, total and valid_until, and warns about resend", async () => {
    mocks.getQuoteById.mockResolvedValue(
      found({
        quote_number: 5,
        quote_prefix: "QUO",
        valid_until: "2026-12-01",
      }),
    );
    const draft = await sendQuoteTool(ctx, { quote_id: QUOTE });
    expect(draft.summary).toContain("to Acme Corp <billing@acme.test>");
    expect(draft.summary).toContain("It will be marked sent.");
    expect(draft.summary).not.toContain("emails it again");
    expect(draft.data).toMatchObject({
      status: "needs_confirmation",
      needs_confirmation: true,
      recipient: { name: "Acme Corp", email: "billing@acme.test" },
      quote_number: "QUO-0005",
      total: 105,
      valid_until: "2026-12-01",
      can_send: true,
    });

    mocks.getQuoteById.mockResolvedValue(found({ status: "accepted" }));
    const accepted = await sendQuoteTool(ctx, { quote_id: QUOTE });
    expect(accepted.summary).toContain(
      "already marked accepted, so this emails it again",
    );
    expect(mocks.sendQuoteDal).not.toHaveBeenCalled();
  });

  it("sends with confirm, invalidates cache, and returns the sent quote", async () => {
    mocks.sendQuoteDal.mockResolvedValue(ok({ id: QUOTE }));
    mocks.getQuoteById
      .mockResolvedValueOnce(found())
      .mockResolvedValueOnce(found({ status: "sent", quote_number: 5 }));
    const result = await sendQuoteTool(ctx, {
      quote_id: QUOTE,
      confirm: true,
    });
    expect(mocks.sendQuoteDal).toHaveBeenCalledWith(QUOTE, ctx);
    expect(result.summary).toBe(
      "Emailed quote QUO-0005 ($105.00) to billing@acme.test. Its status is sent.",
    );
    expect(result.data.status).toBe("sent");
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quotes-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quote-${QUOTE}`, {
      expire: 0,
    });
  });

  it("reports a failed send or missing quote", async () => {
    mocks.sendQuoteDal.mockResolvedValue(
      err({ reason: "Failed to send quote", message: "SES down" }),
    );
    expect(
      (await sendQuoteTool(ctx, { quote_id: QUOTE, confirm: true })).summary,
    ).toBe("Failed to send quote: SES down");

    mocks.getQuoteById.mockResolvedValue({
      data: null,
      error: "Quote not found",
    });
    expect((await sendQuoteTool(ctx, { quote_id: QUOTE })).isError).toBe(true);
  });
});

describe("get_quote_pdf", () => {
  it("attaches the PDF as a resource, not in the JSON", async () => {
    mocks.getQuotePdfDal.mockResolvedValue(
      ok({ pdf: Buffer.from("%PDF"), quote: { total: "105.00" } }),
    );
    const result = await getQuotePdfTool(ctx, { quote_id: QUOTE });
    expect(result.summary).toContain(
      "($105.00) is attached as quote-44444444.pdf",
    );
    expect(result.data).toEqual({
      quote_id: QUOTE,
      quote_number: null,
      filename: "quote-44444444.pdf",
      mime_type: "application/pdf",
      size_bytes: 4,
    });
    expect(result.resources).toEqual([
      {
        uri: `invoicepro://quotes/${QUOTE}/quote-44444444.pdf`,
        mimeType: "application/pdf",
        blob: Buffer.from("%PDF").toString("base64"),
      },
    ]);

    mocks.getQuotePdfDal.mockResolvedValue(
      ok({
        pdf: Buffer.from("%PDF"),
        quote: { total: "105.00", quote_number: 42, quote_prefix: "QUO" },
      }),
    );
    const numbered = await getQuotePdfTool(ctx, { quote_id: QUOTE });
    expect(numbered.summary).toBe(
      `The PDF of quote QUO-0042 ($105.00) is attached as QUO-0042.pdf. It's also at https://www.invoicepro.patmac.ca/quotes/${QUOTE}.`,
    );
    expect(numbered.data).toMatchObject({
      quote_number: "QUO-0042",
      filename: "QUO-0042.pdf",
    });

    mocks.getQuotePdfDal.mockResolvedValue(err({ reason: "Quote not found" }));
    expect((await getQuotePdfTool(ctx, { quote_id: QUOTE })).isError).toBe(
      true,
    );
  });
});

describe("convert_quote_to_invoice", () => {
  it("rejects passing both payment_terms and due_date", async () => {
    const result = await convertQuoteToInvoiceTool(ctx, {
      quote_id: QUOTE,
      payment_terms: "net_30",
      due_date: "2026-12-31",
    });
    expect(result.isError).toBe(true);
    expect(result.summary).toBe("Pass payment_terms or due_date, not both.");
    expect(mocks.getQuoteById).not.toHaveBeenCalled();
  });

  it("rejects missing or already-converted quotes before preview or conversion", async () => {
    mocks.getQuoteById.mockResolvedValueOnce({
      data: null,
      error: "Quote not found",
    });
    expect(
      (await convertQuoteToInvoiceTool(ctx, { quote_id: QUOTE })).isError,
    ).toBe(true);

    mocks.getQuoteById.mockResolvedValueOnce(
      found({ status: "converted", converted_invoice_id: INVOICE }),
    );
    const byStatus = await convertQuoteToInvoiceTool(ctx, { quote_id: QUOTE });
    expect(byStatus.isError).toBe(true);
    expect(byStatus.data.status).toBe("already_converted");
    expect(mocks.convertQuoteToInvoiceDal).not.toHaveBeenCalled();

    mocks.getQuoteById.mockResolvedValueOnce(
      found({ status: "accepted", converted_invoice_id: INVOICE }),
    );
    const byInvoiceId = await convertQuoteToInvoiceTool(ctx, {
      quote_id: QUOTE,
      confirm: true,
    });
    expect(byInvoiceId.isError).toBe(true);
    expect(byInvoiceId.data.status).toBe("already_converted");
    expect(mocks.convertQuoteToInvoiceDal).not.toHaveBeenCalled();
  });

  it("previews conversion with payment terms or due date without confirm", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-11T15:00:00.000Z"));
    mocks.getQuoteById.mockResolvedValue(
      found({ quote_number: 9, quote_prefix: "QUO" }),
    );

    const net30 = await convertQuoteToInvoiceTool(ctx, {
      quote_id: QUOTE,
      payment_terms: "net_30",
    });
    expect(net30.isError).toBeUndefined();
    expect(net30.summary).toContain("QUO-0009");
    expect(net30.summary).toContain("due Dec 11, 2026");
    expect(net30.summary).toContain("monthly invoice limit");
    expect(net30.data).toMatchObject({
      status: "needs_confirmation",
      needs_confirmation: true,
      quote_number: "QUO-0009",
      total: 105,
      due_date: "2026-12-11",
      payment_due: "Dec 11, 2026",
    });

    const receipt = await convertQuoteToInvoiceTool(ctx, { quote_id: QUOTE });
    expect(receipt.summary).toContain("due upon receipt");
    expect(receipt.data.due_date).toBeNull();
    expect(mocks.convertQuoteToInvoiceDal).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("converts with confirm: true, invalidates caches, and returns quote + invoice", async () => {
    mocks.convertQuoteToInvoiceDal.mockResolvedValue(
      ok({ quote: { id: QUOTE }, invoice: { id: INVOICE } }),
    );
    mocks.getQuoteById
      .mockResolvedValueOnce(found({ quote_number: 9, quote_prefix: "QUO" }))
      .mockResolvedValueOnce(
        found({
          quote_number: 9,
          quote_prefix: "QUO",
          status: "converted",
          converted_invoice_id: INVOICE,
        }),
      );

    const result = await convertQuoteToInvoiceTool(ctx, {
      quote_id: QUOTE,
      due_date: "2026-12-15",
      confirm: true,
    });
    expect(mocks.convertQuoteToInvoiceDal).toHaveBeenCalledWith(
      QUOTE,
      "2026-12-15",
      ctx,
    );
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quotes-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`quote-${QUOTE}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`invoices-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`stats-${ORG}`, {
      expire: 0,
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(`invoice-${INVOICE}`, {
      expire: 0,
    });
    expect(result.isError).toBeUndefined();
    expect(result.summary).toContain("Converted quote QUO-0009");
    expect(result.summary).toContain("draft invoice INV-0042");
    expect(result.summary).toContain(
      `https://www.invoicepro.patmac.ca/invoices/${INVOICE}`,
    );
    expect(result.data).toMatchObject({
      status: "converted",
      quote: {
        quote_id: QUOTE,
        status: "converted",
        converted_invoice_id: INVOICE,
        converted_invoice_url: `https://www.invoicepro.patmac.ca/invoices/${INVOICE}`,
      },
      invoice: {
        invoice_id: INVOICE,
        invoice_number: "INV-0042",
        app_url: `https://www.invoicepro.patmac.ca/invoices/${INVOICE}`,
      },
      can_send: true,
    });
  });

  it("handles unnumbered invoice fallback, plan limit errors, and reload failures", async () => {
    mocks.convertQuoteToInvoiceDal.mockResolvedValueOnce(
      err({
        reason:
          "Usage limit reached, limit: 5 a month with your plan. Consider upgrading.",
      }),
    );
    const limited = await convertQuoteToInvoiceTool(ctx, {
      quote_id: QUOTE,
      confirm: true,
    });
    expect(limited.isError).toBe(true);
    expect(limited.summary).toBe(
      "Usage limit reached, limit: 5 a month with your plan. Consider upgrading.",
    );

    mocks.convertQuoteToInvoiceDal.mockResolvedValueOnce(
      ok({ quote: { id: QUOTE }, invoice: { id: INVOICE } }),
    );
    mocks.getQuoteById
      .mockResolvedValueOnce(found())
      .mockResolvedValueOnce({ data: null, error: "Failed to fetch quote." });
    expect(
      (await convertQuoteToInvoiceTool(ctx, { quote_id: QUOTE, confirm: true }))
        .summary,
    ).toBe("Failed to fetch quote.");

    mocks.convertQuoteToInvoiceDal.mockResolvedValueOnce(
      ok({ quote: { id: QUOTE }, invoice: { id: INVOICE } }),
    );
    mocks.getQuoteById
      .mockResolvedValueOnce(found())
      .mockResolvedValueOnce(found({ status: "converted" }));
    mocks.getInvoiceById.mockResolvedValueOnce({
      data: null,
      error: "Failed to fetch invoice.",
    });
    expect(
      (await convertQuoteToInvoiceTool(ctx, { quote_id: QUOTE, confirm: true }))
        .summary,
    ).toBe("Failed to fetch invoice.");

    mocks.convertQuoteToInvoiceDal.mockResolvedValueOnce(
      ok({ quote: { id: QUOTE }, invoice: { id: INVOICE } }),
    );
    mocks.getQuoteById
      .mockResolvedValueOnce(found())
      .mockResolvedValueOnce(found({ status: "converted" }));
    mocks.getInvoiceById.mockResolvedValueOnce({
      data: fullInvoice({ invoice_number: null }),
      error: null,
    });
    const unnumbered = await convertQuoteToInvoiceTool(ctx, {
      quote_id: QUOTE,
      confirm: true,
    });
    expect(unnumbered.summary).toContain(`draft invoice ${INVOICE}`);
  });
});
