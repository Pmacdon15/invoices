import { z } from "zod";
import { getInvoiceById } from "@/dal/invoices";
import {
  convertQuoteToInvoiceDal,
  createQuoteDal,
  deleteQuoteDal,
  getQuoteById,
  getQuotePdfDal,
  getQuotes,
  sendQuoteDal,
  updateQuoteDal,
  updateQuoteStatusDal,
} from "@/dal/quotes";
import type {
  CreateQuoteInput,
  FullQuote,
  Quote,
  QuoteStatus,
} from "@/dal/types";
import { calculateInvoiceTotals, lineItemName } from "@/lib/invoice-totals";
import {
  formatDueDate,
  ISO_DATE_PATTERN,
  toIsoDate,
} from "@/lib/payment-terms";
import {
  formatValidUntil,
  isQuoteExpired,
  validUntilForPreset,
} from "@/lib/quote-expiry";
import { formatQuoteNumber } from "@/lib/quote-number";
import type { CallerContext } from "@/mcp/caller";
import {
  createCustomer,
  customerContactFields,
  customerView,
  orgIdField,
} from "@/mcp/catalog-tools";
import {
  APP_ORIGIN,
  BOTH_TERMS_AND_DATE,
  confirmField,
  dueDateField,
  invoiceView,
  lineItemInput,
  paymentTermsField,
  resolveDueDate,
  resolveItems,
  SEND_EMAIL_FEATURE,
  totalOverrideField,
} from "@/mcp/invoice-tools";
import {
  dalFailure,
  failure,
  invalidate,
  money,
  type ToolResult,
} from "@/mcp/results";

/*
 * Quote tools: list, read, create, edit, change status, delete, send,
 * download PDF and convert to an invoice, through the same data layer
 * (org scoping, Clerk Billing plan limits, and the send_email feature) as
 * the Quotes pages.
 */

const QUOTE_STATUSES = [
  "draft",
  "sent",
  "accepted",
  "declined",
  "converted",
] as const;

const EDITABLE_QUOTE_STATUSES = [
  "draft",
  "sent",
  "accepted",
  "declined",
] as const;

type EditableQuoteStatus = (typeof EDITABLE_QUOTE_STATUSES)[number];

const VALID_FOR_DAYS = [7, 14, 30, 60] as const;

const quoteIdField = z
  .string()
  .describe("The quote's ID (from list_quotes or create_quote).");

const validForDaysField = z
  .literal(VALID_FOR_DAYS)
  .optional()
  .describe(
    "How many days the quote is valid for: 7, 14, 30 or 60 (counted from the quote date). Or pass valid_until instead.",
  );

const validUntilField = z
  .string()
  .regex(ISO_DATE_PATTERN, "Use YYYY-MM-DD")
  .nullable()
  .optional()
  .describe(
    "A specific expiration date (YYYY-MM-DD), instead of valid_for_days. null means no expiry.",
  );

const notesField = z
  .string()
  .max(2000)
  .nullable()
  .optional()
  .describe(
    "Optional notes or terms shown on the quote, PDF and email (up to 2000 characters). Pass null to clear.",
  );

const BOTH_VALIDITY_AND_DATE = "Pass valid_for_days or valid_until, not both.";

/**
 * The expiration date the tool's validity days or explicit date set, counted
 * from the quote date; undefined when neither was given.
 */
function resolveValidUntil(
  args: { valid_for_days?: 7 | 14 | 30 | 60; valid_until?: string | null },
  quoteDate: string,
): { ok: true; validUntil: string | null | undefined } | { ok: false } {
  if (args.valid_for_days !== undefined && args.valid_until !== undefined) {
    return { ok: false };
  }
  if (args.valid_for_days !== undefined) {
    return {
      ok: true,
      validUntil: validUntilForPreset(
        String(args.valid_for_days) as "7" | "14" | "30" | "60",
        quoteDate,
      ),
    };
  }
  return { ok: true, validUntil: args.valid_until };
}

/** A quote as tools return it. */
export function quoteView(quote: FullQuote) {
  const items = quote.items.map((item) => ({
    product_id: item.product_id ?? null,
    description: item.description ?? null,
    name: lineItemName(item),
    one_off: !item.product_id,
    quantity: Number(item.quantity),
    unit_price: Number(item.unit_price),
    amount: Number(item.quantity) * Number(item.unit_price),
  }));
  const taxRate = Number(quote.tax_rate ?? 0);
  const totals = calculateInvoiceTotals(items, taxRate);
  const override =
    quote.total_override === null || quote.total_override === undefined
      ? null
      : Number(quote.total_override);
  const convertedInvoiceId = quote.converted_invoice_id ?? null;
  return {
    quote_id: quote.id,
    quote_number: formatQuoteNumber(quote.quote_number, quote.quote_prefix),
    status: quote.status,
    // Sent and past its valid_until date; stored status stays "sent".
    expired: isQuoteExpired(quote),
    valid_until: quote.valid_until ?? null,
    validity: formatValidUntil(quote.valid_until),
    notes: quote.notes ?? null,
    customer: customerView(quote.customer),
    items,
    tax_rate: taxRate,
    subtotal: totals.subtotal,
    tax_amount: totals.tax,
    computed_total: totals.total,
    total_override: override,
    total: Number(quote.total),
    converted_invoice_id: convertedInvoiceId,
    converted_invoice_url: convertedInvoiceId
      ? `${APP_ORIGIN}/invoices/${convertedInvoiceId}`
      : null,
    created_at: new Date(quote.created_at).toISOString(),
    app_url: `${APP_ORIGIN}/quotes/${quote.id}`,
  };
}

/** What a summary calls the quote: its number, or its ID without one. */
function nameOf(quote: { quote_id: string; quote_number: string | null }) {
  return quote.quote_number ?? quote.quote_id;
}

/** "no expiry" or "valid until Dec 11, 2026". */
function validText(quote: ReturnType<typeof quoteView>) {
  return quote.valid_until ? `valid until ${quote.validity}` : "no expiry";
}

function oneLine(quote: ReturnType<typeof quoteView>) {
  const status = quote.expired ? "expired" : quote.status;
  return `${money.format(quote.total)} to ${quote.customer.name} (${status})`;
}

/** The whole quote, read fresh after any change. */
async function quoteResult(
  ctx: CallerContext,
  quoteId: string,
  summary: (quote: ReturnType<typeof quoteView>) => string,
  extra: Record<string, unknown> = {},
): Promise<ToolResult> {
  const result = await getQuoteById(quoteId, ctx, true);
  if (result.error !== null) return failure(result.error);
  const quote = quoteView(result.data);
  return {
    summary: summary(quote),
    data: {
      ...extra,
      quote,
      organization: { org_id: ctx.orgId, name: ctx.org.name },
      can_send: ctx.has({ feature: SEND_EMAIL_FEATURE }),
    },
  };
}

// ---------- reads ----------

export const listQuotesInputSchema = z.object({
  org_id: orgIdField,
  query: z
    .string()
    .max(200)
    .optional()
    .describe(
      "Search by customer name or email, quote number (e.g. QUO-0042), quote ID, total or date (YYYY-MM-DD).",
    ),
  status: z
    .enum(QUOTE_STATUSES)
    .optional()
    .describe(
      "Only quotes with this status ('draft', 'sent', 'accepted', 'declined', 'converted'). Expired quotes are sent ones with expired: true.",
    ),
  page: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Page of results, 10 per page, newest first. Defaults to 1."),
});

export async function listQuotesTool(
  ctx: CallerContext,
  args: z.infer<typeof listQuotesInputSchema>,
): Promise<ToolResult> {
  const page = args.page ?? 1;
  const result = await getQuotes(
    page,
    args.query || undefined,
    ctx,
    args.status as QuoteStatus | undefined,
  );
  if (result.error !== null) return failure(result.error);
  const quotes = result.data.data.map((quote: Quote) => ({
    quote_id: quote.id,
    quote_number: formatQuoteNumber(quote.quote_number, quote.quote_prefix),
    customer: quote.customer
      ? {
          customer_id: quote.customer.id,
          name: quote.customer.name,
          email: quote.customer.email,
        }
      : null,
    status: quote.status,
    expired: isQuoteExpired(quote),
    valid_until: quote.valid_until ?? null,
    total: Number(quote.total),
    converted_invoice_id: quote.converted_invoice_id ?? null,
    created_at: new Date(quote.created_at).toISOString(),
    app_url: `${APP_ORIGIN}/quotes/${quote.id}`,
  }));
  return {
    summary:
      result.data.totalCount === 0
        ? "No quotes match."
        : `${result.data.totalCount} quote(s); page ${page} of ${result.data.totalPages}.`,
    data: {
      quotes,
      page,
      total_pages: result.data.totalPages,
      total_count: result.data.totalCount,
    },
  };
}

export const getQuoteInputSchema = z.object({
  org_id: orgIdField,
  quote_id: quoteIdField,
});

export async function getQuoteTool(
  ctx: CallerContext,
  args: z.infer<typeof getQuoteInputSchema>,
): Promise<ToolResult> {
  return quoteResult(
    ctx,
    args.quote_id,
    (quote) => `Quote ${nameOf(quote)}: ${oneLine(quote)}.`,
  );
}

// ---------- create / update ----------

const newQuoteCustomerInput = z
  .object({
    name: z.string().min(2).max(200).describe("Customer or company name."),
    email: z.string().max(320).describe("Email address quotes are sent to."),
    ...customerContactFields,
  })
  .describe(
    "A customer who isn't saved yet: they're added to the customer list, then quoted. Only after the user agreed to add them.",
  );

export const createQuoteInputSchema = z.object({
  org_id: orgIdField,
  customer_id: z
    .string()
    .optional()
    .describe("An existing customer's ID (from list_customers)."),
  new_customer: newQuoteCustomerInput.optional(),
  items: z
    .array(lineItemInput)
    .min(1)
    .describe("The line items: catalog products and/or one-off items."),
  tax_rate: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe("Tax percentage, e.g. 5 for 5%. Defaults to 0."),
  status: z
    .enum(EDITABLE_QUOTE_STATUSES)
    .optional()
    .describe(
      "Defaults to 'draft'. Setting 'sent' doesn't email it; use send_quote for that.",
    ),
  total_override: totalOverrideField,
  valid_for_days: validForDaysField,
  valid_until: validUntilField,
  notes: notesField,
});

export async function createQuoteTool(
  ctx: CallerContext,
  args: z.infer<typeof createQuoteInputSchema>,
): Promise<ToolResult> {
  if (!args.customer_id && !args.new_customer) {
    return failure(
      "Say who the quote is for: a customer_id from list_customers, or new_customer for someone not saved yet.",
    );
  }
  if (args.customer_id && args.new_customer) {
    return failure("Pass customer_id or new_customer, not both.");
  }
  // A new quote is dated today.
  const validity = resolveValidUntil(args, toIsoDate(new Date()) as string);
  if (!validity.ok) return failure(BOTH_VALIDITY_AND_DATE);

  const items = await resolveItems(ctx, args.items);
  if (!items.ok) return failure(items.error);

  let customerId = args.customer_id;
  let createdCustomer: string | null = null;
  if (args.new_customer) {
    const created = await createCustomer(ctx, args.new_customer);
    if (created.isErr()) return dalFailure(created.error);
    customerId = created.value.id;
    createdCustomer = created.value.name;
  }

  const notes = args.notes ? args.notes.trim() || null : null;

  const result = await createQuoteDal(
    {
      customer_id: customerId as string,
      items: items.items,
      tax_rate: args.tax_rate ?? 0,
      status: args.status ?? "draft",
      total_override: args.total_override ?? null,
      valid_until: validity.validUntil ?? null,
      notes,
    },
    ctx,
  );
  if (result.isErr()) return dalFailure(result.error);
  invalidate(ctx.orgId, ["quotes"], undefined, result.value.id);

  return quoteResult(
    ctx,
    result.value.id,
    (quote) =>
      `${createdCustomer ? `Added customer ${createdCustomer} and created` : "Created"} quote ${nameOf(quote)}: ${oneLine(quote)}, ${validText(quote)}. It hasn't been emailed; use send_quote when the user wants it sent.`,
  );
}

export const updateQuoteInputSchema = z.object({
  org_id: orgIdField,
  quote_id: quoteIdField,
  customer_id: z
    .string()
    .optional()
    .describe("Quote a different existing customer."),
  items: z
    .array(lineItemInput)
    .min(1)
    .optional()
    .describe(
      "The complete new list of line items (replaces all of them). Leave out to keep the items.",
    ),
  tax_rate: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe("New tax percentage."),
  status: z
    .enum(EDITABLE_QUOTE_STATUSES)
    .optional()
    .describe("New status. Setting 'sent' doesn't email it."),
  total_override: totalOverrideField,
  valid_for_days: validForDaysField,
  valid_until: validUntilField,
  notes: notesField,
});

export async function updateQuoteTool(
  ctx: CallerContext,
  args: z.infer<typeof updateQuoteInputSchema>,
): Promise<ToolResult> {
  const current = await getQuoteById(args.quote_id, ctx, true);
  if (current.error !== null) return failure(current.error);
  const quote = current.data;
  // Validity days count from the day the quote was made.
  const validity = resolveValidUntil(
    args,
    toIsoDate(new Date(quote.created_at)) as string,
  );
  if (!validity.ok) return failure(BOTH_VALIDITY_AND_DATE);

  let items: CreateQuoteInput["items"] = quote.items.map((item) => ({
    product_id: item.product_id ?? null,
    description: item.description ?? null,
    quantity: Number(item.quantity),
    unit_price: Number(item.unit_price),
  }));
  if (args.items) {
    const resolved = await resolveItems(ctx, args.items);
    if (!resolved.ok) return failure(resolved.error);
    items = resolved.items;
  }

  const notes =
    args.notes === undefined
      ? (quote.notes ?? null)
      : args.notes
        ? args.notes.trim() || null
        : null;

  const result = await updateQuoteDal(
    {
      id: quote.id,
      customer_id: args.customer_id ?? quote.customer_id,
      items,
      tax_rate: args.tax_rate ?? Number(quote.tax_rate ?? 0),
      status: args.status ?? quote.status,
      total_override:
        args.total_override === undefined
          ? (quote.total_override ?? null)
          : args.total_override,
      valid_until:
        validity.validUntil === undefined
          ? (quote.valid_until ?? null)
          : validity.validUntil,
      notes,
    },
    ctx,
  );
  if (result.isErr()) return dalFailure(result.error);
  invalidate(ctx.orgId, ["quotes"], undefined, quote.id);

  return quoteResult(
    ctx,
    quote.id,
    (updated) =>
      `Updated quote ${nameOf(updated)}: ${oneLine(updated)}, ${validText(updated)}.`,
  );
}

export const updateQuoteStatusInputSchema = z.object({
  org_id: orgIdField,
  quote_id: quoteIdField,
  status: z
    .enum(EDITABLE_QUOTE_STATUSES)
    .describe(
      "'draft', 'sent', 'accepted' or 'declined'. Setting 'sent' doesn't email it; use send_quote for that.",
    ),
});

export async function updateQuoteStatusTool(
  ctx: CallerContext,
  args: z.infer<typeof updateQuoteStatusInputSchema>,
): Promise<ToolResult> {
  const result = await updateQuoteStatusDal(
    args.quote_id,
    args.status as EditableQuoteStatus,
    ctx,
  );
  if (result.isErr()) return dalFailure(result.error);
  invalidate(ctx.orgId, ["quotes"], undefined, args.quote_id);
  return quoteResult(
    ctx,
    args.quote_id,
    (quote) => `Quote ${nameOf(quote)} is now ${quote.status}.`,
  );
}

// ---------- delete / send / pdf / convert ----------

export const deleteQuoteInputSchema = z.object({
  org_id: orgIdField,
  quote_id: quoteIdField,
  confirm: confirmField("permanently delete this quote"),
});

export async function deleteQuoteTool(
  ctx: CallerContext,
  args: z.infer<typeof deleteQuoteInputSchema>,
): Promise<ToolResult> {
  const current = await getQuoteById(args.quote_id, ctx, true);
  if (current.error !== null) return failure(current.error);
  const quote = quoteView(current.data);
  if (!args.confirm) {
    return {
      summary: `Permanently delete quote ${nameOf(quote)} (${oneLine(quote)})? This can't be undone. Ask the user, then call delete_quote again with confirm: true.`,
      data: { status: "needs_confirmation", needs_confirmation: true, quote },
    };
  }
  const result = await deleteQuoteDal(args.quote_id, ctx);
  if (result.isErr()) return dalFailure(result.error);
  invalidate(ctx.orgId, ["quotes"], undefined, args.quote_id);
  return {
    summary: `Deleted quote ${nameOf(quote)}.`,
    data: { status: "deleted", quote_id: quote.quote_id },
  };
}

export const sendQuoteInputSchema = z.object({
  org_id: orgIdField,
  quote_id: quoteIdField,
  confirm: confirmField("email this quote to the customer"),
});

export async function sendQuoteTool(
  ctx: CallerContext,
  args: z.infer<typeof sendQuoteInputSchema>,
): Promise<ToolResult> {
  if (!ctx.has({ feature: SEND_EMAIL_FEATURE })) {
    return failure(
      `${ctx.org.name}'s plan doesn't include emailing quotes. Upgrade on the Plans page, or download the PDF with get_quote_pdf and send it yourself.`,
      { status: "send_email_not_in_plan" },
    );
  }
  const current = await getQuoteById(args.quote_id, ctx, true);
  if (current.error !== null) return failure(current.error);
  const quote = quoteView(current.data);

  if (!args.confirm) {
    const statusNote =
      quote.status === "draft"
        ? " It will be marked sent."
        : ` It's already marked ${quote.status}, so this emails it again.`;
    return {
      summary: `Email quote ${nameOf(quote)} for ${money.format(quote.total)} (${validText(quote)}) to ${quote.customer.name} <${quote.customer.email}>, with the PDF attached?${statusNote} Ask the user, then call send_quote again with confirm: true.`,
      data: {
        status: "needs_confirmation",
        needs_confirmation: true,
        recipient: {
          name: quote.customer.name,
          email: quote.customer.email,
        },
        quote_number: quote.quote_number,
        total: quote.total,
        valid_until: quote.valid_until,
        quote,
        organization: { org_id: ctx.orgId, name: ctx.org.name },
        can_send: true,
      },
    };
  }

  const result = await sendQuoteDal(args.quote_id, ctx);
  if (result.isErr()) return dalFailure(result.error);
  invalidate(ctx.orgId, ["quotes"], undefined, args.quote_id);
  return quoteResult(
    ctx,
    args.quote_id,
    (sent) =>
      `Emailed quote ${nameOf(sent)} (${money.format(sent.total)}) to ${sent.customer.email}. Its status is ${sent.status}.`,
    { status: "sent" },
  );
}

export const getQuotePdfInputSchema = z.object({
  org_id: orgIdField,
  quote_id: quoteIdField,
});

export async function getQuotePdfTool(
  ctx: CallerContext,
  args: z.infer<typeof getQuotePdfInputSchema>,
): Promise<ToolResult> {
  const result = await getQuotePdfDal(args.quote_id, ctx);
  if (result.isErr()) return dalFailure(result.error);
  const number = formatQuoteNumber(
    result.value.quote.quote_number,
    result.value.quote.quote_prefix,
  );
  const filename = number
    ? `${number}.pdf`
    : `quote-${args.quote_id.slice(0, 8)}.pdf`;
  const base64 = result.value.pdf.toString("base64");
  return {
    summary: `The PDF of quote ${number ?? args.quote_id} (${money.format(Number(result.value.quote.total))}) is attached as ${filename}. It's also at ${APP_ORIGIN}/quotes/${args.quote_id}.`,
    data: {
      quote_id: args.quote_id,
      quote_number: number,
      filename,
      mime_type: "application/pdf",
      size_bytes: result.value.pdf.length,
    },
    resources: [
      {
        uri: `invoicepro://quotes/${args.quote_id}/${filename}`,
        mimeType: "application/pdf",
        blob: base64,
      },
    ],
  };
}

export const convertQuoteToInvoiceInputSchema = z.object({
  org_id: orgIdField,
  quote_id: quoteIdField,
  payment_terms: paymentTermsField,
  due_date: dueDateField,
  confirm: confirmField("convert this quote into a draft invoice"),
});

export async function convertQuoteToInvoiceTool(
  ctx: CallerContext,
  args: z.infer<typeof convertQuoteToInvoiceInputSchema>,
): Promise<ToolResult> {
  // The created invoice is dated today.
  const due = resolveDueDate(args, toIsoDate(new Date()) as string);
  if (!due.ok) return failure(BOTH_TERMS_AND_DATE);
  const dueDate = due.dueDate ?? null;

  const current = await getQuoteById(args.quote_id, ctx, true);
  if (current.error !== null) return failure(current.error);
  const quote = quoteView(current.data);

  if (quote.status === "converted" || quote.converted_invoice_id) {
    return failure("Quote has already been converted to an invoice.", {
      status: "already_converted",
      quote,
    });
  }

  if (!args.confirm) {
    const dueLabel = dueDate
      ? `due ${formatDueDate(dueDate)}`
      : "due upon receipt";
    return {
      summary: `Convert quote ${nameOf(quote)} (${money.format(quote.total)} to ${quote.customer.name}) into a draft invoice (${dueLabel})? This creates a new invoice and counts toward your plan's monthly invoice limit. Ask the user, then call convert_quote_to_invoice again with confirm: true.`,
      data: {
        status: "needs_confirmation",
        needs_confirmation: true,
        quote_number: quote.quote_number,
        customer: quote.customer,
        total: quote.total,
        due_date: dueDate,
        payment_due: formatDueDate(dueDate),
        warning:
          "Converting creates a new draft invoice and counts against your organization's monthly invoice limit.",
        quote,
        organization: { org_id: ctx.orgId, name: ctx.org.name },
      },
    };
  }

  const result = await convertQuoteToInvoiceDal(args.quote_id, dueDate, ctx);
  if (result.isErr()) return dalFailure(result.error);

  const invoiceId = result.value.invoice.id;
  invalidate(
    ctx.orgId,
    ["quotes", "invoices", "stats"],
    invoiceId,
    args.quote_id,
  );

  const [updatedQuoteResult, createdInvoiceResult] = await Promise.all([
    getQuoteById(args.quote_id, ctx, true),
    getInvoiceById(invoiceId, ctx, true),
  ]);
  if (updatedQuoteResult.error !== null) {
    return failure(updatedQuoteResult.error);
  }
  if (createdInvoiceResult.error !== null) {
    return failure(createdInvoiceResult.error);
  }

  const updatedQuote = quoteView(updatedQuoteResult.data);
  const invoice = invoiceView(createdInvoiceResult.data);
  const invoiceLabel = invoice.invoice_number ?? invoice.invoice_id;

  return {
    summary: `Converted quote ${nameOf(updatedQuote)} into draft invoice ${invoiceLabel} (${money.format(invoice.total)} to ${invoice.customer.name}). Open it at ${invoice.app_url}. It hasn't been emailed; use send_invoice when the user wants it sent.`,
    data: {
      status: "converted",
      quote: updatedQuote,
      invoice,
      organization: { org_id: ctx.orgId, name: ctx.org.name },
      can_send: ctx.has({ feature: SEND_EMAIL_FEATURE }),
    },
  };
}
