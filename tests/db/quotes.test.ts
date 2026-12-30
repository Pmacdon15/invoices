import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSqlMock } from "./sql-mock";

const mocks = vi.hoisted(() => {
  const pdf = {
    instances: [] as Array<Record<string, ReturnType<typeof vi.fn>>>,
    output: new ArrayBuffer(4) as ArrayBuffer,
  };
  return {
    neon: vi.fn(),
    cacheTag: vi.fn(),
    createInvoiceDb: vi.fn(),
    send: vi.fn(),
    sesConfig: vi.fn(),
    command: vi.fn(),
    pdf,
  };
});

vi.mock("@neondatabase/serverless", () => ({ neon: mocks.neon }));
vi.mock("next/cache", () => ({ cacheTag: mocks.cacheTag }));
vi.mock("@/db/invoices", () => ({ createInvoiceDb: mocks.createInvoiceDb }));
vi.mock("jspdf", () => ({
  jsPDF: class {
    calls: Record<string, ReturnType<typeof vi.fn>>;
    constructor() {
      this.calls = {
        addImage: vi.fn(),
        addPage: vi.fn(),
        setFontSize: vi.fn(),
        setFont: vi.fn(),
        text: vi.fn(),
        line: vi.fn(),
        output: vi.fn(() => mocks.pdf.output),
      };
      Object.assign(this, this.calls);
      mocks.pdf.instances.push(this.calls);
    }
  },
}));
vi.mock("@aws-sdk/client-ses", () => ({
  SESClient: class {
    constructor(config: unknown) {
      mocks.sesConfig(config);
    }
    send = mocks.send;
  },
  SendRawEmailCommand: class {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
      mocks.command(input);
    }
  },
}));

import type { CreateQuoteInput, UpdateQuoteInput } from "@/dal/types";
import {
  convertQuoteToInvoiceDb,
  createQuoteDb,
  deleteQuoteDb,
  fetchingQuoteByIdDb,
  fetchingQuotesDb,
  getQuotePdfDb,
  loadQuoteByIdDb,
  searchQuotesDb,
  sendQuoteDb,
  updateQuoteDb,
  updateQuoteStatusDb,
} from "@/db/quotes";

const sql = createSqlMock();

type Loose<T> = Omit<T, "tax_rate"> & { tax_rate?: number };
const create = (input: Loose<CreateQuoteInput>, orgId: string) =>
  createQuoteDb(input as CreateQuoteInput, orgId);
const update = (input: Loose<UpdateQuoteInput>, orgId: string) =>
  updateQuoteDb(input as UpdateQuoteInput, orgId);

beforeEach(() => {
  sql.reset();
  mocks.neon.mockReturnValue(sql.sql);
  mocks.createInvoiceDb.mockReset();
  mocks.pdf.instances.length = 0;
  mocks.pdf.output = new ArrayBuffer(4);
  mocks.send.mockReset();
  mocks.sesConfig.mockReset();
  mocks.command.mockReset();
  vi.stubEnv("DATABASE_URL", "postgres://test");
});

const ORG = "org_1";
const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const P1 = "22222222-2222-4222-8222-222222222222";
const P2 = "33333333-3333-4333-8333-333333333333";

const row = {
  id: "quo-1",
  customer_id: CUSTOMER_ID,
  total: 230,
  tax_rate: 15,
  total_override: null,
  status: "draft" as const,
  org_id: ORG,
  valid_until: "2026-02-15",
  notes: "Valid for 30 days",
  quote_number: 42,
  quote_prefix: "QUO",
  converted_invoice_id: null,
  converted_at: null,
  created_at: "2026-01-15T12:00:00.000Z",
};

const items = [
  { product_id: P1, quantity: 2, unit_price: 50 },
  { product_id: P2, quantity: 1, unit_price: 100 },
];

describe("config errors", () => {
  it.each([
    ["fetchingQuotesDb", () => fetchingQuotesDb(ORG)],
    ["searchQuotesDb", () => searchQuotesDb(ORG, "x")],
    ["fetchingQuoteByIdDb", () => fetchingQuoteByIdDb("quo-1", ORG)],
    ["loadQuoteByIdDb", () => loadQuoteByIdDb("quo-1", ORG)],
    ["getQuotePdfDb", () => getQuotePdfDb("quo-1", ORG, "Org")],
    [
      "createQuoteDb",
      () => create({ customer_id: CUSTOMER_ID, status: "draft", items }, ORG),
    ],
    [
      "updateQuoteDb",
      () =>
        update(
          { id: "quo-1", customer_id: CUSTOMER_ID, status: "draft", items },
          ORG,
        ),
    ],
    ["updateQuoteStatusDb", () => updateQuoteStatusDb("quo-1", "sent", ORG)],
    ["deleteQuoteDb", () => deleteQuoteDb("quo-1", ORG)],
    ["sendQuoteDb", () => sendQuoteDb("quo-1", ORG, "Org")],
    ["convertQuoteToInvoiceDb", () => convertQuoteToInvoiceDb("quo-1", ORG)],
  ])("%s throws without DATABASE_URL", async (_name, run) => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(run()).rejects.toThrow("Config Error");
  });
});

describe("fetchingQuotesDb", () => {
  it("paginates quotes for the org, normalizes Date columns, and caches under org+page tags", async () => {
    sql.respond(({ text }) => {
      if (text.includes("COUNT(*)")) return [{ total: "15" }];
      return [
        {
          ...row,
          valid_until: new Date(2026, 1, 15),
          converted_at: new Date("2026-01-20T08:00:00.000Z"),
          expired: false,
          customer_name: "Acme",
          customer_email: "a@acme.test",
        },
      ];
    });

    const res = await fetchingQuotesDb(ORG, 2);

    expect(mocks.cacheTag).toHaveBeenCalledWith(
      `quotes-${ORG}`,
      `quotes-${ORG}-page-2`,
    );
    expect(res).toEqual({
      data: [
        expect.objectContaining({
          id: "quo-1",
          valid_until: "2026-02-15",
          converted_at: "2026-01-20T08:00:00.000Z",
          customer: {
            id: CUSTOMER_ID,
            name: "Acme",
            email: "a@acme.test",
            org_id: ORG,
          },
        }),
      ],
      currentPage: 2,
      totalPages: 2,
      totalCount: 15,
    });
  });

  it("filters by search query and status", async () => {
    sql.respond(({ text }) => {
      if (text.includes("COUNT(*)")) return [{ total: "1" }];
      return [
        {
          ...row,
          customer_name: "Acme",
          customer_email: "a@acme.test",
        },
      ];
    });

    const res = await fetchingQuotesDb(ORG, 1, "QUO-0042", "sent");
    expect(res.totalCount).toBe(1);
    const whereCall = sql.calls.find((c) => c.text.startsWith("WHERE"));
    expect(whereCall?.text).toContain("q.quote_prefix");
    expect(whereCall?.values).toContain("%QUO-0042%");
    expect(whereCall?.values).toContain("sent");
  });

  it("filters by query without status", async () => {
    sql.respond(({ text }) => {
      if (text.includes("COUNT(*)")) return [{ total: "0" }];
      return [];
    });

    const res = await fetchingQuotesDb(ORG, 1, "acme");
    expect(res.data).toEqual([]);
    const whereCall = sql.calls.find((c) => c.text.startsWith("WHERE"));
    expect(whereCall?.values[1]).toBeNull();
  });

  it("filters by status without query", async () => {
    sql.respond(({ text }) => {
      if (text.includes("COUNT(*)")) return [{ total: "0" }];
      return [];
    });

    const res = await fetchingQuotesDb(ORG, 1, undefined, "accepted");
    expect(res.data).toEqual([]);
    const whereCall = sql.calls.find((c) => c.text.startsWith("WHERE"));
    expect(whereCall?.values).toEqual([ORG, "accepted", "accepted"]);
  });
});

describe("searchQuotesDb", () => {
  it("searches quotes with customer details and caches under org tag", async () => {
    sql.respond(() => [
      {
        ...row,
        valid_until: new Date(2026, 2, 1),
        customer_name: "Beta",
        customer_email: "b@beta.test",
        customer_status: "active",
      },
    ]);

    const res = await searchQuotesDb(ORG, "Beta");
    expect(mocks.cacheTag).toHaveBeenCalledWith(`quotes-${ORG}`);
    expect(res).toHaveLength(1);
    expect(res[0].valid_until).toBe("2026-03-01");
    expect(res[0].customer).toEqual({
      id: CUSTOMER_ID,
      name: "Beta",
      email: "b@beta.test",
      org_id: ORG,
      status: "active",
    });
  });
});

describe("fetchingQuoteByIdDb & loadQuoteByIdDb", () => {
  it("returns null when quote is not found", async () => {
    await expect(fetchingQuoteByIdDb("quo-1", ORG)).resolves.toBeNull();
    expect(mocks.cacheTag).toHaveBeenCalledWith("quote-quo-1", `quotes-${ORG}`);
  });

  it("loads quote with full customer contact info, catalog items, and one-off items", async () => {
    sql.respond(({ text }) => {
      if (text.includes("FROM quote_items")) {
        return [
          {
            id: "qi-1",
            quote_id: "quo-1",
            product_id: P1,
            description: null,
            quantity: 2,
            unit_price: 50,
            product_name: "Consulting",
            product_status: "active",
          },
          {
            id: "qi-2",
            quote_id: "quo-1",
            product_id: P2,
            description: null,
            quantity: 1,
            unit_price: 25,
            product_name: null,
            product_status: null,
          },
          {
            id: "qi-3",
            quote_id: "quo-1",
            product_id: null,
            description: "Travel fee",
            quantity: 1,
            unit_price: 75,
            product_name: null,
            product_status: null,
          },
        ];
      }
      return [
        {
          ...row,
          customer_name: "Acme",
          customer_email: "a@acme.test",
          customer_status: "active",
          customer_phone: "555-0100",
          customer_address_line1: "1 Main St",
          customer_address_line2: null,
          customer_city: "Calgary",
          customer_region: "AB",
          customer_postal_code: "T2P 1J9",
          customer_country: "Canada",
        },
      ];
    });

    const full = await loadQuoteByIdDb("quo-1", ORG);
    expect(full?.customer).toMatchObject({
      id: CUSTOMER_ID,
      name: "Acme",
      phone: "555-0100",
      city: "Calgary",
    });
    expect(full?.items).toEqual([
      expect.objectContaining({
        id: "qi-1",
        product: {
          id: P1,
          name: "Consulting",
          price: 50,
          org_id: ORG,
          status: "active",
        },
      }),
      expect.objectContaining({
        id: "qi-2",
        product: {
          id: P2,
          name: "",
          price: 25,
          org_id: ORG,
          status: "deleted",
        },
      }),
      expect.objectContaining({
        id: "qi-3",
        description: "Travel fee",
        product: null,
      }),
    ]);
  });
});

describe("createQuoteDb", () => {
  const input = {
    customer_id: CUSTOMER_ID,
    status: "draft" as const,
    tax_rate: 15,
    valid_until: "2026-02-15",
    notes: "  Valid for 30 days  ",
    items,
  };

  it("inserts the quote with atomic numbering and items", async () => {
    sql.respond(() => [{ ...row, customer_ok: "1", products_ok: "2" }]);

    await expect(create(input, ORG)).resolves.toEqual(row);

    const [query] = sql.queries();
    expect(query.text).toContain("last_quote_number");
    expect(query.text).toContain("INSERT INTO quotes");
    expect(query.text).toContain("INSERT INTO quote_items");
    expect(query.values).toContain("Valid for 30 days");
    expect(query.values).toContain(230);
  });

  it("defaults tax_rate, total_override, valid_until, and empty notes, and supports one-off items", async () => {
    sql.respond(() => [{ ...row, customer_ok: "1", products_ok: "0" }]);

    await create(
      {
        customer_id: CUSTOMER_ID,
        status: "draft",
        total_override: 99,
        notes: "   ",
        items: [{ description: "Custom job", quantity: 1, unit_price: 50 }],
      },
      ORG,
    );

    const [query] = sql.queries();
    expect(query.values).toContain(99);
    expect(query.values).toContain(0);
    expect(query.values).toContainEqual(["Custom job"]);
    expect(query.values).toContainEqual([null]);
  });

  it("throws when the customer is missing or disabled", async () => {
    sql.respond(() => [{ id: null, customer_ok: "0", products_ok: "2" }]);
    await expect(create(input, ORG)).rejects.toThrow(
      "Customer not found or is disabled",
    );
  });

  it("throws when one or more products are missing or disabled", async () => {
    sql.respond(() => [{ id: null, customer_ok: "1", products_ok: "1" }]);
    await expect(create(input, ORG)).rejects.toThrow(
      "One or more products are not found or are disabled",
    );
  });

  it("throws generic failure when insert returns no id despite valid customer/products", async () => {
    sql.respond(() => [{ id: null, customer_ok: "1", products_ok: "2" }]);
    await expect(create(input, ORG)).rejects.toThrow("Failed to create quote");
  });

  it("handles empty result row cleanly", async () => {
    sql.respond(() => []);
    await expect(create(input, ORG)).rejects.toThrow(
      "One or more products are not found or are disabled",
    );
  });
});

describe("updateQuoteDb", () => {
  const input = {
    id: "quo-1",
    customer_id: CUSTOMER_ID,
    status: "sent" as const,
    tax_rate: 15,
    valid_until: "2026-03-01",
    notes: "Updated note",
    items,
  };

  it("updates the quote and replaces its items", async () => {
    sql.respond(() => [
      {
        ...row,
        status: "sent",
        customer_ok: "1",
        products_ok: "2",
        existing_status: "draft",
        existing_converted_invoice_id: null,
      },
    ]);

    await expect(update(input, ORG)).resolves.toMatchObject({
      id: "quo-1",
      status: "sent",
    });

    const [query] = sql.queries();
    expect(query.text).toContain("DELETE FROM quote_items");
    expect(query.text).toContain("status != 'converted'");
  });

  it("defaults optional tax_rate, total_override, valid_until, notes and supports one-off items", async () => {
    sql.respond(() => [
      {
        ...row,
        customer_ok: "1",
        products_ok: "0",
        existing_status: "draft",
        existing_converted_invoice_id: null,
      },
    ]);

    await update(
      {
        id: "quo-1",
        customer_id: CUSTOMER_ID,
        status: "draft",
        total_override: 120,
        items: [{ description: "Fee", quantity: 1, unit_price: 50 }],
      },
      ORG,
    );

    const [query] = sql.queries();
    expect(query.values).toContain(120);
    expect(query.values).toContainEqual(["Fee"]);
  });

  it("rejects editing a quote whose status is already converted", async () => {
    sql.respond(() => [
      {
        id: null,
        customer_ok: "1",
        products_ok: "2",
        existing_status: "converted",
        existing_converted_invoice_id: null,
      },
    ]);
    await expect(update(input, ORG)).rejects.toThrow(
      "Converted quotes cannot be edited",
    );
  });

  it("rejects editing a quote that already has converted_invoice_id", async () => {
    sql.respond(() => [
      {
        id: null,
        customer_ok: "1",
        products_ok: "2",
        existing_status: "accepted",
        existing_converted_invoice_id: "inv-99",
      },
    ]);
    await expect(update(input, ORG)).rejects.toThrow(
      "Converted quotes cannot be edited",
    );
  });

  it("rejects a missing or deleted customer", async () => {
    sql.respond(() => [
      {
        id: null,
        customer_ok: "0",
        products_ok: "2",
        existing_status: "draft",
        existing_converted_invoice_id: null,
      },
    ]);
    await expect(update(input, ORG)).rejects.toThrow(
      "Customer not found or is disabled",
    );
  });

  it("rejects missing or deleted products", async () => {
    sql.respond(() => [
      {
        id: null,
        customer_ok: "1",
        products_ok: "0",
        existing_status: "draft",
        existing_converted_invoice_id: null,
      },
    ]);
    await expect(update(input, ORG)).rejects.toThrow(
      "One or more products are not found or are disabled",
    );
  });

  it("throws when the quote isn't in the org", async () => {
    sql.respond(() => [
      {
        id: null,
        customer_ok: "1",
        products_ok: "2",
        existing_status: null,
        existing_converted_invoice_id: null,
      },
    ]);
    await expect(update(input, ORG)).rejects.toThrow(
      "Quote not found or not authorized",
    );
  });

  it("handles missing result row on update", async () => {
    sql.respond(() => []);
    await expect(update(input, ORG)).rejects.toThrow(
      "One or more products are not found or are disabled",
    );
  });
});

describe("updateQuoteStatusDb", () => {
  it("updates the quote status within the org", async () => {
    sql.respond(() => [{ ...row, status: "accepted" }]);
    await expect(
      updateQuoteStatusDb("quo-1", "accepted", ORG),
    ).resolves.toMatchObject({ status: "accepted" });
    expect(sql.queries()[0].values).toEqual(["accepted", "quo-1", ORG]);
  });

  it("throws when no quote matches", async () => {
    await expect(
      updateQuoteStatusDb("quo-1", "declined", "org_2"),
    ).rejects.toThrow("Quote not found or not authorized");
  });
});

describe("deleteQuoteDb", () => {
  it("deletes quote items then the quote", async () => {
    sql.respond(({ text }) => {
      if (text.startsWith("DELETE FROM quotes")) return [row];
      return [];
    });

    await expect(deleteQuoteDb("quo-1", ORG)).resolves.toEqual(row);
    expect(sql.queries().map((q) => q.text)).toEqual([
      expect.stringContaining("DELETE FROM quote_items"),
      expect.stringContaining("DELETE FROM quotes"),
    ]);
  });

  it("throws when the quote isn't found", async () => {
    await expect(deleteQuoteDb("quo-1", ORG)).rejects.toThrow(
      "Quote not found or not authorized",
    );
  });
});

describe("getQuotePdfDb & sendQuoteDb", () => {
  const quoteRow = {
    ...row,
    valid_until: new Date(2026, 1, 14),
    customer_name: "Ann <script>",
    customer_email: "ann@acme.com",
    customer_status: "active",
    customer_phone: "403-555-0100",
    customer_address_line1: "1 Main & 2nd",
    customer_address_line2: null,
    customer_city: "Calgary",
    customer_region: "AB",
    customer_postal_code: "T2P 1J9",
    customer_country: "Canada",
  };

  const itemRows = [
    {
      id: "qi-1",
      quote_id: "quo-1",
      product_id: P1,
      description: null,
      product_name: "Design & Build",
      product_status: "active",
      quantity: 2,
      unit_price: 50,
    },
    {
      id: "qi-2",
      quote_id: "quo-1",
      product_id: null,
      product_name: null,
      product_status: null,
      description: "Support",
      quantity: 1,
      unit_price: 100,
    },
  ];

  function respondWith(
    opts: { quote?: unknown; items?: unknown[]; updated?: unknown[] } = {},
  ) {
    sql.respond(({ text }) => {
      if (text.includes("FROM quote_items")) return opts.items ?? itemRows;
      if (text.startsWith("UPDATE quotes"))
        return opts.updated ?? [{ ...row, status: "sent" }];
      return "quote" in opts ? [opts.quote].filter(Boolean) : [quoteRow];
    });
  }

  const rawEmail = () => {
    const input = mocks.command.mock.calls.at(-1)?.[0] as {
      RawMessage: { Data: Buffer };
    };
    return input.RawMessage.Data.toString();
  };

  beforeEach(() => {
    vi.stubEnv("AWS_ACCESS_KEY_ID", "AKID");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "SECRET");
    vi.stubEnv("AWS_REGION", "ca-central-1");
    vi.stubEnv("SES_FROM_EMAIL", "quotes@invoicepro.test");
    mocks.send.mockResolvedValue({});
  });

  it("getQuotePdfDb returns null when quote is not found", async () => {
    respondWith({ quote: undefined });
    await expect(getQuotePdfDb("quo-1", ORG, "Org")).resolves.toBeNull();
  });

  it("getQuotePdfDb builds a QUOTE PDF with logo, notes, tax, and pagination", async () => {
    const manyItems = Array.from({ length: 20 }, (_, i) => ({
      ...itemRows[0],
      id: `qi-${i}`,
      product_name: `Item ${i}`,
    }));
    respondWith({ items: manyItems });
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    } as Response);

    const res = await getQuotePdfDb(
      "quo-1",
      ORG,
      "Acme Co",
      "https://example.test/logo.png",
    );

    expect(res?.pdf).toBeInstanceOf(Buffer);
    const pdf = mocks.pdf.instances[0];
    expect(pdf.addImage).toHaveBeenCalledOnce();
    expect(pdf.addPage).toHaveBeenCalled();
    expect(pdf.text).toHaveBeenCalledWith("QUOTE", 105, expect.any(Number), {
      align: "center",
    });
    expect(pdf.text).toHaveBeenCalledWith(
      "Quote #: QUO-0042",
      20,
      expect.any(Number),
    );
    expect(pdf.text).toHaveBeenCalledWith("Notes:", 20, expect.any(Number));
    expect(pdf.text).toHaveBeenCalledWith(
      "Valid for 30 days",
      20,
      expect.any(Number),
      { maxWidth: 170 },
    );
  });

  it("getQuotePdfDb tolerates logo fetch failures, zero tax, no notes, no phone/address, and no quote_number", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network"));
    respondWith({
      quote: {
        ...quoteRow,
        tax_rate: undefined,
        notes: null,
        quote_number: null,
        customer_phone: null,
        customer_address_line1: null,
        customer_city: null,
        customer_region: null,
        customer_postal_code: null,
        customer_country: null,
      },
    });

    const res = await getQuotePdfDb(
      "quo-1",
      ORG,
      "Acme Co",
      "https://example.test/bad.png",
    );

    expect(res?.pdf).toBeInstanceOf(Buffer);
    const pdf = mocks.pdf.instances[0];
    expect(pdf.addImage).not.toHaveBeenCalled();
    expect(pdf.text).toHaveBeenCalledWith(
      "Quote #: quo-1",
      20,
      expect.any(Number),
    );
  });

  it.each([
    ["AWS_ACCESS_KEY_ID"],
    ["AWS_SECRET_ACCESS_KEY"],
  ])("sendQuoteDb refuses to send without %s", async (name) => {
    vi.stubEnv(name, "");
    await expect(sendQuoteDb("quo-1", ORG, "Org")).rejects.toThrow(
      "AWS SES credentials are not configured",
    );
    expect(sql.calls).toHaveLength(0);
  });

  it("sendQuoteDb throws when quote is not found", async () => {
    respondWith({ quote: undefined });
    await expect(sendQuoteDb("quo-1", ORG, "Org")).rejects.toThrow(
      "Quote not found or not authorized",
    );
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("sendQuoteDb emails escaped HTML quote with PDF attachment and updates status", async () => {
    respondWith();
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    } as Response);

    const updated = await sendQuoteDb(
      "quo-1",
      ORG,
      "Acme Co",
      "https://example.test/logo.png",
      "admin@acme.test",
    );

    expect(updated.status).toBe("sent");
    expect(mocks.sesConfig).toHaveBeenCalledWith({
      region: "ca-central-1",
      credentials: { accessKeyId: "AKID", secretAccessKey: "SECRET" },
    });
    expect(mocks.send).toHaveBeenCalledOnce();
    const email = rawEmail();
    expect(email).toContain("Quote from");
    expect(email).toContain("QUO-0042.pdf");
    expect(email).toContain("Ann &lt;script&gt;");
    expect(email).toContain("admin@acme.test");
    // Questions go to the org's admin, not back to the customer.
    expect(email).toContain(
      'please reach out to us at <a href="mailto:admin@acme.test"',
    );
    expect(email).not.toContain(`mailto:${quoteRow.customer_email}`);
    expect(email).toContain("Valid for 30 days");
    expect(email).toContain("Tax (15%)");
    expect(email).toContain("Estimated Total");
  });

  it("sendQuoteDb uses default AWS_REGION/SES_FROM_EMAIL and omits optional sections when absent", async () => {
    vi.stubEnv("AWS_REGION", "");
    vi.stubEnv("SES_FROM_EMAIL", "");
    delete process.env.AWS_REGION;
    delete process.env.SES_FROM_EMAIL;

    respondWith({
      quote: {
        ...quoteRow,
        tax_rate: undefined,
        notes: null,
        valid_until: null,
        quote_number: null,
        customer_phone: null,
        customer_address_line1: null,
        customer_city: null,
        customer_region: null,
        customer_postal_code: null,
        customer_country: null,
      },
    });

    await sendQuoteDb("quo-1", ORG, "Acme Co");

    expect(mocks.sesConfig).toHaveBeenCalledWith({
      region: "us-east-1",
      credentials: { accessKeyId: "AKID", secretAccessKey: "SECRET" },
    });
    const email = rawEmail();
    expect(email).toContain("<invoices@yourdomain.com>");
    expect(email).toContain("quote-quo-1.pdf");
    expect(email).not.toContain("Tax (");
    expect(email).not.toContain("organization administrator");
    // With no admin email, the contact line names the org instead.
    expect(email).not.toContain("mailto:");
    expect(email).toContain("please reach out to <strong>Acme Co</strong>.");
  });

  it("sendQuoteDb throws when status update returns no row", async () => {
    respondWith({ updated: [] });
    await expect(sendQuoteDb("quo-1", ORG, "Acme Co")).rejects.toThrow(
      "Quote not found or not authorized",
    );
  });
});

describe("convertQuoteToInvoiceDb", () => {
  const quoteRow = {
    ...row,
    status: "accepted" as const,
    total_override: 250,
    customer_name: "Acme",
    customer_email: "a@acme.test",
    customer_status: "active",
    customer_phone: null,
    customer_address_line1: null,
    customer_address_line2: null,
    customer_city: null,
    customer_region: null,
    customer_postal_code: null,
    customer_country: null,
  };

  const itemRows = [
    {
      id: "qi-1",
      quote_id: "quo-1",
      product_id: P1,
      description: null,
      quantity: 2,
      unit_price: 50,
      product_name: "Consulting",
      product_status: "active",
    },
    {
      id: "qi-2",
      quote_id: "quo-1",
      product_id: null,
      description: "Travel",
      quantity: 1,
      unit_price: 75,
      product_name: null,
      product_status: null,
    },
  ];

  const createdInvoice = {
    id: "inv-77",
    customer_id: CUSTOMER_ID,
    status: "draft",
    total: 250,
    tax_rate: 15,
    total_override: 250,
    org_id: ORG,
    due_date: "2026-03-01",
    invoice_number: 12,
    invoice_prefix: "INV",
    created_at: "2026-02-01T00:00:00.000Z",
  };

  it("throws when quote is not found", async () => {
    await expect(convertQuoteToInvoiceDb("quo-1", ORG)).rejects.toThrow(
      "Quote not found or not authorized",
    );
  });

  it("throws when quote status is already converted", async () => {
    sql.respond(({ text }) => {
      if (text.includes("FROM quote_items")) return itemRows;
      return [{ ...quoteRow, status: "converted" }];
    });

    await expect(convertQuoteToInvoiceDb("quo-1", ORG)).rejects.toThrow(
      "Quote has already been converted to an invoice",
    );
    expect(mocks.createInvoiceDb).not.toHaveBeenCalled();
  });

  it("throws when quote already has converted_invoice_id", async () => {
    sql.respond(({ text }) => {
      if (text.includes("FROM quote_items")) return itemRows;
      return [{ ...quoteRow, converted_invoice_id: "inv-existing" }];
    });

    await expect(convertQuoteToInvoiceDb("quo-1", ORG)).rejects.toThrow(
      "Quote has already been converted to an invoice",
    );
    expect(mocks.createInvoiceDb).not.toHaveBeenCalled();
  });

  it("creates an invoice and marks the quote converted with optional due_date and total_override", async () => {
    sql.respond(({ text }) => {
      if (text.includes("FROM quote_items")) return itemRows;
      if (text.startsWith("UPDATE quotes")) {
        return [
          {
            ...row,
            status: "converted",
            converted_invoice_id: "inv-77",
            converted_at: new Date("2026-02-01T10:00:00.000Z"),
          },
        ];
      }
      return [quoteRow];
    });
    mocks.createInvoiceDb.mockResolvedValue(createdInvoice);

    const res = await convertQuoteToInvoiceDb("quo-1", ORG, "2026-03-01");

    expect(mocks.createInvoiceDb).toHaveBeenCalledWith(
      {
        customer_id: CUSTOMER_ID,
        status: "draft",
        tax_rate: 15,
        total_override: 250,
        due_date: "2026-03-01",
        items: [
          { product_id: P1, description: null, quantity: 2, unit_price: 50 },
          {
            product_id: null,
            description: "Travel",
            quantity: 1,
            unit_price: 75,
          },
        ],
      },
      ORG,
    );
    expect(res).toEqual({
      quote: expect.objectContaining({
        id: "quo-1",
        status: "converted",
        converted_invoice_id: "inv-77",
        converted_at: "2026-02-01T10:00:00.000Z",
      }),
      invoice: createdInvoice,
    });
  });

  it("converts cleanly when total_override, tax_rate, and dueDate are null/omitted", async () => {
    sql.respond(({ text }) => {
      if (text.includes("FROM quote_items")) return itemRows;
      if (text.startsWith("UPDATE quotes")) {
        return [
          {
            ...row,
            status: "converted",
            converted_invoice_id: "inv-77",
          },
        ];
      }
      return [{ ...quoteRow, total_override: null, tax_rate: undefined }];
    });
    mocks.createInvoiceDb.mockResolvedValue(createdInvoice);

    await convertQuoteToInvoiceDb("quo-1", ORG);

    expect(mocks.createInvoiceDb).toHaveBeenCalledWith(
      expect.objectContaining({
        tax_rate: 0,
        total_override: null,
        due_date: null,
      }),
      ORG,
    );
  });

  it("throws when marking the quote converted returns no row", async () => {
    sql.respond(({ text }) => {
      if (text.includes("FROM quote_items")) return itemRows;
      if (text.startsWith("UPDATE quotes")) return [];
      return [quoteRow];
    });
    mocks.createInvoiceDb.mockResolvedValue(createdInvoice);

    await expect(convertQuoteToInvoiceDb("quo-1", ORG)).rejects.toThrow(
      "Quote not found or not authorized",
    );
  });
});
