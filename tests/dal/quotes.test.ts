import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  protect: vi.fn(),
  clerkClient: vi.fn(),
  getOrganization: vi.fn(),
  getOrganizationMembershipList: vi.fn(),
  getUser: vi.fn(),
  isOverMemberShipLimit: vi.fn(),
  getMonthlyInvoiceCount: vi.fn(),
  convertQuoteToInvoiceDb: vi.fn(),
  createQuoteDb: vi.fn(),
  deleteQuoteDb: vi.fn(),
  fetchingQuoteByIdDb: vi.fn(),
  fetchingQuotesDb: vi.fn(),
  getQuotePdfDb: vi.fn(),
  loadQuoteByIdDb: vi.fn(),
  searchQuotesDb: vi.fn(),
  sendQuoteDb: vi.fn(),
  updateQuoteDb: vi.fn(),
  updateQuoteStatusDb: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: { protect: mocks.protect },
  clerkClient: mocks.clerkClient,
}));
vi.mock("@/db/clerk", () => ({
  isOverMemberShipLimit: mocks.isOverMemberShipLimit,
}));
vi.mock("@/db/invoices", () => ({
  getMonthlyInvoiceCount: mocks.getMonthlyInvoiceCount,
}));
vi.mock("@/db/quotes", () => ({
  convertQuoteToInvoiceDb: mocks.convertQuoteToInvoiceDb,
  createQuoteDb: mocks.createQuoteDb,
  deleteQuoteDb: mocks.deleteQuoteDb,
  fetchingQuoteByIdDb: mocks.fetchingQuoteByIdDb,
  fetchingQuotesDb: mocks.fetchingQuotesDb,
  getQuotePdfDb: mocks.getQuotePdfDb,
  loadQuoteByIdDb: mocks.loadQuoteByIdDb,
  searchQuotesDb: mocks.searchQuotesDb,
  sendQuoteDb: mocks.sendQuoteDb,
  updateQuoteDb: mocks.updateQuoteDb,
  updateQuoteStatusDb: mocks.updateQuoteStatusDb,
}));

import {
  convertQuoteToInvoiceDal,
  createQuoteDal,
  deleteQuoteDal,
  getQuoteById,
  getQuotePdfDal,
  getQuotes,
  searchQuotesDal,
  sendQuoteDal,
  updateQuoteDal,
  updateQuoteStatusDal,
} from "@/dal/quotes";

const ID = "11111111-1111-4111-8111-111111111111";
const CUSTOMER = "22222222-2222-4222-8222-222222222222";
const PRODUCT = "33333333-3333-4333-8333-333333333333";

const input = {
  customer_id: CUSTOMER,
  status: "draft" as const,
  tax_rate: 5,
  items: [{ product_id: PRODUCT, quantity: 2, unit_price: 10 }],
};

function signIn(features: string[] = [], orgId: string | null = "org_1") {
  mocks.protect.mockResolvedValue({
    orgId,
    has: ({ feature }: { feature: string }) => features.includes(feature),
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  signIn();
  mocks.isOverMemberShipLimit.mockResolvedValue(false);
  mocks.getMonthlyInvoiceCount.mockResolvedValue(0);
  mocks.clerkClient.mockResolvedValue({
    organizations: {
      getOrganization: mocks.getOrganization,
      getOrganizationMembershipList: mocks.getOrganizationMembershipList,
    },
    users: { getUser: mocks.getUser },
  });
});

describe("getQuotes", () => {
  it("returns the org's quotes page", async () => {
    mocks.fetchingQuotesDb.mockResolvedValue({ data: [] });
    await expect(getQuotes(2, "acme")).resolves.toEqual({
      data: { data: [] },
      error: null,
    });
    expect(mocks.fetchingQuotesDb).toHaveBeenCalledWith(
      "org_1",
      2,
      "acme",
      undefined,
    );
  });

  it("supports an explicit auth context and status filter", async () => {
    mocks.fetchingQuotesDb.mockResolvedValue({ data: [] });
    await getQuotes(
      1,
      undefined,
      { orgId: "org_ctx", has: () => true },
      "sent",
    );
    expect(mocks.protect).not.toHaveBeenCalled();
    expect(mocks.fetchingQuotesDb).toHaveBeenCalledWith(
      "org_ctx",
      1,
      undefined,
      "sent",
    );
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    await expect(getQuotes(1)).resolves.toEqual({
      data: null,
      error: "No org",
    });
  });

  it("reports a database failure", async () => {
    mocks.fetchingQuotesDb.mockRejectedValue(new Error("down"));
    await expect(getQuotes(1)).resolves.toEqual({
      data: null,
      error: "Database error occurred.",
    });
  });
});

describe("getQuoteById", () => {
  it("returns the cached quote by default", async () => {
    mocks.fetchingQuoteByIdDb.mockResolvedValue({ id: ID });
    await expect(getQuoteById(ID)).resolves.toEqual({
      data: { id: ID },
      error: null,
    });
    expect(mocks.fetchingQuoteByIdDb).toHaveBeenCalledWith(ID, "org_1");
  });

  it("bypasses cache when fresh is true", async () => {
    mocks.loadQuoteByIdDb.mockResolvedValue({ id: ID });
    await expect(getQuoteById(ID, undefined, true)).resolves.toEqual({
      data: { id: ID },
      error: null,
    });
    expect(mocks.loadQuoteByIdDb).toHaveBeenCalledWith(ID, "org_1");
  });

  it("returns Quote not found when null", async () => {
    mocks.fetchingQuoteByIdDb.mockResolvedValue(null);
    await expect(getQuoteById(ID)).resolves.toEqual({
      data: null,
      error: "Quote not found",
    });
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    await expect(getQuoteById(ID)).resolves.toEqual({
      data: null,
      error: "No org",
    });
  });

  it("reports a database failure", async () => {
    mocks.fetchingQuoteByIdDb.mockRejectedValue(new Error("down"));
    await expect(getQuoteById(ID)).resolves.toEqual({
      data: null,
      error: "Failed to fetch quote.",
    });
  });
});

describe("createQuoteDal", () => {
  it("creates a quote with validated input", async () => {
    mocks.createQuoteDb.mockResolvedValue({ id: ID });
    const result = await createQuoteDal(input);
    expect(result._unsafeUnwrap()).toEqual({ id: ID });
    expect(mocks.createQuoteDb).toHaveBeenCalledWith(input, "org_1");
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    expect((await createQuoteDal(input))._unsafeUnwrapErr()).toEqual({
      reason: "Not authorized",
    });
  });

  it("returns validation errors for invalid input", async () => {
    const res = await createQuoteDal({ ...input, items: [] });
    expect(res._unsafeUnwrapErr().reason).toBe("Validation failed");
    expect(mocks.createQuoteDb).not.toHaveBeenCalled();
  });

  it.each([
    [
      new Error("Customer not found or is disabled"),
      "Customer not found or is disabled",
    ],
    [
      new Error("One or more products are not found or are disabled"),
      "One or more products are not found or are disabled",
    ],
    [new Error("boom"), "Db failed to create quote"],
    ["non-error", "Db failed to create quote"],
  ])("maps DB error %s to %s", async (err, reason) => {
    mocks.createQuoteDb.mockRejectedValue(err);
    expect((await createQuoteDal(input))._unsafeUnwrapErr()).toEqual({
      reason,
    });
  });
});

describe("updateQuoteDal", () => {
  const updateInput = { ...input, id: ID };

  it("updates a quote with validated input", async () => {
    mocks.updateQuoteDb.mockResolvedValue({ id: ID });
    const res = await updateQuoteDal(updateInput);
    expect(res._unsafeUnwrap()).toEqual({ id: ID });
    expect(mocks.updateQuoteDb).toHaveBeenCalledWith(updateInput, "org_1");
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    expect((await updateQuoteDal(updateInput))._unsafeUnwrapErr()).toEqual({
      reason: "Not authorized",
    });
  });

  it("returns validation errors for invalid input", async () => {
    const res = await updateQuoteDal({ ...updateInput, id: "bad" });
    expect(res._unsafeUnwrapErr().reason).toBe("Validation failed");
  });

  it.each([
    [
      new Error("Converted quotes cannot be edited"),
      "Converted quotes cannot be edited",
    ],
    [
      new Error("Customer not found or is disabled"),
      "Customer not found or is disabled",
    ],
    [
      new Error("One or more products are not found or are disabled"),
      "One or more products are not found or are disabled",
    ],
    [new Error("boom"), "Db failed to update quote"],
    ["non-error", "Db failed to update quote"],
  ])("maps DB error %s to %s", async (err, reason) => {
    mocks.updateQuoteDb.mockRejectedValue(err);
    expect((await updateQuoteDal(updateInput))._unsafeUnwrapErr()).toEqual({
      reason,
    });
  });
});

describe("updateQuoteStatusDal", () => {
  it("updates quote status", async () => {
    mocks.updateQuoteStatusDb.mockResolvedValue({ id: ID, status: "accepted" });
    const res = await updateQuoteStatusDal(ID, "accepted");
    expect(res._unsafeUnwrap()).toEqual({ id: ID, status: "accepted" });
    expect(mocks.updateQuoteStatusDb).toHaveBeenCalledWith(
      ID,
      "accepted",
      "org_1",
    );
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    expect((await updateQuoteStatusDal(ID, "sent"))._unsafeUnwrapErr()).toEqual(
      { reason: "Not authorized" },
    );
  });

  it("rejects invalid id or status", async () => {
    expect(
      (await updateQuoteStatusDal("bad", "sent"))._unsafeUnwrapErr().reason,
    ).toBe("Validation failed");
  });

  it("maps DB failures", async () => {
    mocks.updateQuoteStatusDb.mockRejectedValue(new Error("boom"));
    expect(
      (await updateQuoteStatusDal(ID, "declined"))._unsafeUnwrapErr(),
    ).toEqual({ reason: "Db failed to update quote" });
  });
});

describe("deleteQuoteDal", () => {
  it("deletes quote", async () => {
    mocks.deleteQuoteDb.mockResolvedValue({ id: ID });
    expect((await deleteQuoteDal(ID))._unsafeUnwrap()).toEqual({ id: ID });
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    expect((await deleteQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Not authorized",
    });
  });

  it("rejects invalid id", async () => {
    expect((await deleteQuoteDal("bad"))._unsafeUnwrapErr().reason).toBe(
      "Validation failed",
    );
  });

  it("maps DB failures", async () => {
    mocks.deleteQuoteDb.mockRejectedValue(new Error("boom"));
    expect((await deleteQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Db failed to delete quote",
    });
  });
});

describe("getQuotePdfDal", () => {
  it("builds a PDF with org image when hasImage is true", async () => {
    mocks.getOrganization.mockResolvedValue({
      name: "Acme",
      hasImage: true,
      imageUrl: "https://example.test/logo.png",
    });
    mocks.getQuotePdfDb.mockResolvedValue({
      pdf: Buffer.from("pdf"),
      quote: { id: ID },
    });

    const res = await getQuotePdfDal(ID);
    expect(res._unsafeUnwrap().quote).toEqual({ id: ID });
    expect(mocks.getQuotePdfDb).toHaveBeenCalledWith(
      ID,
      "org_1",
      "Acme",
      "https://example.test/logo.png",
    );
  });

  it("omits orgImageUrl when hasImage is false", async () => {
    mocks.getOrganization.mockResolvedValue({
      name: "Acme",
      hasImage: false,
      imageUrl: "https://example.test/default.png",
    });
    mocks.getQuotePdfDb.mockResolvedValue({
      pdf: Buffer.from("pdf"),
      quote: { id: ID },
    });

    await getQuotePdfDal(ID);
    expect(mocks.getQuotePdfDb).toHaveBeenCalledWith(
      ID,
      "org_1",
      "Acme",
      undefined,
    );
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    expect((await getQuotePdfDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Not authorized",
    });
  });

  it("rejects invalid id", async () => {
    expect((await getQuotePdfDal("bad"))._unsafeUnwrapErr().reason).toBe(
      "Validation failed",
    );
  });

  it("returns Quote not found when DB returns null", async () => {
    mocks.getOrganization.mockResolvedValue({ name: "Acme", hasImage: false });
    mocks.getQuotePdfDb.mockResolvedValue(null);
    expect((await getQuotePdfDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Quote not found",
    });
  });

  it("returns error when PDF generation fails", async () => {
    mocks.getOrganization.mockRejectedValue(new Error("clerk down"));
    expect((await getQuotePdfDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Failed to build quote PDF",
    });
  });
});

describe("sendQuoteDal", () => {
  it("refuses when org is missing or send_email feature is absent", async () => {
    signIn([], "org_1");
    expect((await sendQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Not authorized",
    });

    signIn(["send_email"], null);
    expect((await sendQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Not authorized",
    });
  });

  it("rejects invalid id", async () => {
    signIn(["send_email"]);
    expect((await sendQuoteDal("bad"))._unsafeUnwrapErr().reason).toBe(
      "Validation failed",
    );
  });

  it("sends quote with admin email when org has an admin", async () => {
    signIn(["send_email"]);
    mocks.getOrganization.mockResolvedValue({
      name: "Acme",
      imageUrl: "https://example.test/logo.png",
    });
    mocks.getOrganizationMembershipList.mockResolvedValue({
      data: [{ role: "org:admin", publicUserData: { userId: "u-1" } }],
    });
    mocks.getUser.mockResolvedValue({
      emailAddresses: [{ emailAddress: "admin@acme.test" }],
    });
    mocks.sendQuoteDb.mockResolvedValue({ id: ID, status: "sent" });

    const res = await sendQuoteDal(ID);
    expect(res._unsafeUnwrap()).toEqual({ id: ID, status: "sent" });
    expect(mocks.sendQuoteDb).toHaveBeenCalledWith(
      ID,
      "org_1",
      "Acme",
      "https://example.test/logo.png",
      "admin@acme.test",
    );
  });

  it("sends quote without admin email when no admin membership exists", async () => {
    signIn(["send_email"]);
    mocks.getOrganization.mockResolvedValue({ name: "Acme" });
    mocks.getOrganizationMembershipList.mockResolvedValue({
      data: [{ role: "org:member", publicUserData: { userId: "u-2" } }],
    });
    mocks.sendQuoteDb.mockResolvedValue({ id: ID, status: "sent" });

    await sendQuoteDal(ID);
    expect(mocks.sendQuoteDb).toHaveBeenCalledWith(
      ID,
      "org_1",
      "Acme",
      undefined,
      undefined,
    );
  });

  it("maps Clerk lookup failures (Error and non-Error)", async () => {
    signIn(["send_email"]);
    mocks.getOrganization.mockRejectedValueOnce(new Error("clerk err"));
    expect((await sendQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Failed to send quote",
      message: "clerk err",
    });

    mocks.getOrganization.mockRejectedValueOnce("raw err");
    expect((await sendQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Failed to send quote",
      message: "Unknown error",
    });
  });

  it("maps sendQuoteDb failures (Error and non-Error)", async () => {
    signIn(["send_email"]);
    mocks.getOrganization.mockResolvedValue({ name: "Acme" });
    mocks.getOrganizationMembershipList.mockResolvedValue({ data: [] });

    mocks.sendQuoteDb.mockRejectedValueOnce(new Error("ses err"));
    expect((await sendQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Failed to send quote",
      message: "ses err",
    });

    mocks.sendQuoteDb.mockRejectedValueOnce("raw err");
    expect((await sendQuoteDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Failed to send quote",
      message: "Unknown error",
    });
  });
});

describe("searchQuotesDal", () => {
  it("returns search results", async () => {
    mocks.searchQuotesDb.mockResolvedValue([{ id: ID }]);
    await expect(searchQuotesDal("acme")).resolves.toEqual({
      data: [{ id: ID }],
      error: null,
    });
    expect(mocks.searchQuotesDb).toHaveBeenCalledWith("org_1", "acme");
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    await expect(searchQuotesDal("acme")).resolves.toEqual({
      data: null,
      error: "No org",
    });
  });

  it("reports a database failure", async () => {
    mocks.searchQuotesDb.mockRejectedValue(new Error("down"));
    await expect(searchQuotesDal("acme")).resolves.toEqual({
      data: null,
      error: "Database error occurred.",
    });
  });
});

describe("convertQuoteToInvoiceDal", () => {
  const converted = { quote: { id: ID }, invoice: { id: "inv-1" } };

  it("converts a quote when under plan limits", async () => {
    signIn(["create_up_to_5_invoices_a_month"]);
    mocks.getMonthlyInvoiceCount.mockResolvedValue(4);
    mocks.convertQuoteToInvoiceDb.mockResolvedValue(converted);

    const res = await convertQuoteToInvoiceDal(ID, "2026-12-31");
    expect(res._unsafeUnwrap()).toEqual(converted);
    expect(mocks.convertQuoteToInvoiceDb).toHaveBeenCalledWith(
      ID,
      "org_1",
      "2026-12-31",
    );
  });

  it("refuses a caller with no org", async () => {
    signIn([], null);
    expect((await convertQuoteToInvoiceDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Not authorized",
    });
  });

  it.each([
    ["create_up_to_100_invoices_a_month", 100],
    ["create_up_to_10_invoices_a_month", 10],
    ["create_up_to_5_invoices_a_month", 5],
  ])("enforces the %s monthly limit of %i", async (feature, limit) => {
    signIn([feature]);
    mocks.getMonthlyInvoiceCount.mockResolvedValue(limit);

    expect((await convertQuoteToInvoiceDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: `Usage limit reached, limit: ${limit} a month with your plan. Consider upgrading.`,
    });
    expect(mocks.convertQuoteToInvoiceDb).not.toHaveBeenCalled();
  });

  it("allows nothing without a plan", async () => {
    expect((await convertQuoteToInvoiceDal(ID))._unsafeUnwrapErr().reason).toBe(
      "Usage limit reached, limit: 0 a month with your plan. Consider upgrading.",
    );
  });

  it("reads plan slugs and limits from the environment", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PRO_INVOICES_SLUG", "pro");
    vi.stubEnv("NEXT_PUBLIC_CLERK_BASIC_INVOICES_SLUG", "basic");
    vi.stubEnv("NEXT_PUBLIC_CLERK_FREE_INVOICES_SLUG", "free");
    vi.stubEnv("NEXT_PUBLIC_PRO_LIMIT", "7");
    vi.stubEnv("NEXT_PUBLIC_BASIC_INVOICE_LIMIT", "3");
    vi.stubEnv("NEXT_PUBLIC_FREE_INVOICE_LIMIT", "1");
    mocks.getMonthlyInvoiceCount.mockResolvedValue(1);
    mocks.convertQuoteToInvoiceDb.mockResolvedValue(converted);

    for (const [feature, ok] of [
      ["pro", true],
      ["basic", true],
      ["free", false],
    ] as const) {
      signIn([feature]);
      expect((await convertQuoteToInvoiceDal(ID)).isOk(), feature).toBe(ok);
    }
  });

  it("refuses an org over its membership limit", async () => {
    signIn(["create_up_to_100_invoices_a_month"]);
    mocks.isOverMemberShipLimit.mockResolvedValue(true);

    expect((await convertQuoteToInvoiceDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Over organization membership limit",
    });
    expect(mocks.convertQuoteToInvoiceDb).not.toHaveBeenCalled();
  });

  it("fails closed when limits check fails", async () => {
    signIn(["create_up_to_100_invoices_a_month"]);
    mocks.getMonthlyInvoiceCount.mockRejectedValue(new Error("down"));

    expect((await convertQuoteToInvoiceDal(ID))._unsafeUnwrapErr()).toEqual({
      reason: "Failed to verify limits",
    });
  });

  it("returns validation errors for invalid id or due_date", async () => {
    signIn(["create_up_to_100_invoices_a_month"]);
    expect(
      (await convertQuoteToInvoiceDal(ID, "not-a-date"))._unsafeUnwrapErr()
        .reason,
    ).toBe("Validation failed");
  });

  it.each([
    [
      new Error("Quote not found or not authorized"),
      "Quote not found or not authorized",
    ],
    [
      new Error("Quote has already been converted to an invoice"),
      "Quote has already been converted to an invoice",
    ],
    [
      new Error("Customer not found or is disabled"),
      "Customer not found or is disabled",
    ],
    [
      new Error("One or more products are not found or are disabled"),
      "One or more products are not found or are disabled",
    ],
    [new Error("boom"), "Db failed to convert quote"],
    ["non-error", "Db failed to convert quote"],
  ])("maps convert DB error %s to %s", async (err, reason) => {
    signIn(["create_up_to_100_invoices_a_month"]);
    mocks.convertQuoteToInvoiceDb.mockRejectedValue(err);

    expect((await convertQuoteToInvoiceDal(ID))._unsafeUnwrapErr()).toEqual({
      reason,
    });
  });
});
