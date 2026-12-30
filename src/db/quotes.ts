import { type NeonQueryFunction, neon } from "@neondatabase/serverless";
import { jsPDF } from "jspdf";
import { cacheTag } from "next/cache";
import type {
  ConvertedQuoteResult,
  CreateQuoteInput,
  FullQuote,
  PaginatedValue,
  Quote,
  QuoteStatus,
  UpdateQuoteInput,
} from "@/dal/types";
import { createInvoiceDb } from "@/db/invoices";
import { addressLines } from "@/lib/address";
import {
  encodeEmailHeader,
  escapeHtml,
  stripHeaderNewlines,
} from "@/lib/email";
import {
  calculateInvoiceTotals,
  invoiceTotal,
  lineItemName,
} from "@/lib/invoice-totals";
import { toIsoDate } from "@/lib/payment-terms";
import { formatValidUntil, quoteValiditySentence } from "@/lib/quote-expiry";
import { formatQuoteNumber, quoteLabel } from "@/lib/quote-number";

/** The customer columns a quote view, PDF or email shows. */
type CustomerColumns = {
  customer_name: string;
  customer_email: string;
  customer_status: "active" | "disabled" | "deleted";
  customer_phone: string | null;
  customer_address_line1: string | null;
  customer_address_line2: string | null;
  customer_city: string | null;
  customer_region: string | null;
  customer_postal_code: string | null;
  customer_country: string | null;
};

/** A line item row joined to its product (null for a one-off item). */
type QuoteItemRow = {
  id: string;
  quote_id: string;
  product_id: string | null;
  description: string | null;
  quantity: number;
  unit_price: number;
  product_name: string | null;
  product_status: "active" | "disabled" | "deleted" | null;
};

type QuoteRow = Quote & CustomerColumns;

/**
 * Normalizes Postgres DATE/TIMESTAMPTZ values on a quote row into strings so
 * the app always passes dates around consistently.
 */
function withIsoQuoteDates<
  T extends { valid_until?: unknown; converted_at?: unknown },
>(row: T): T {
  const valid_until =
    row.valid_until instanceof Date
      ? toIsoDate(row.valid_until)
      : row.valid_until;
  const converted_at =
    row.converted_at instanceof Date
      ? row.converted_at.toISOString()
      : row.converted_at;
  if (valid_until === row.valid_until && converted_at === row.converted_at) {
    return row;
  }
  return { ...row, valid_until, converted_at };
}

/** What a quote is called on its PDF and in its email. */
function quoteTitle(quote: Quote): string {
  return formatQuoteNumber(quote.quote_number, quote.quote_prefix) ?? quote.id;
}

/** The catalog product IDs on a quote; one-off items have none. */
function catalogProductIds(items: { product_id?: string | null }[]): string[] {
  return items
    .map((i) => i.product_id)
    .filter((id): id is string => Boolean(id));
}

async function selectQuoteWithItems(
  sql: NeonQueryFunction<false, false>,
  id: string,
  orgId: string,
): Promise<{ quote: QuoteRow; items: QuoteItemRow[] } | null> {
  const [quote] = (await sql`
    SELECT
      q.*,
      (q.status = 'sent' AND q.valid_until IS NOT NULL AND q.valid_until < CURRENT_DATE) AS expired,
      c.name as customer_name,
      c.email as customer_email,
      c.status as customer_status,
      c.phone as customer_phone,
      c.address_line1 as customer_address_line1,
      c.address_line2 as customer_address_line2,
      c.city as customer_city,
      c.region as customer_region,
      c.postal_code as customer_postal_code,
      c.country as customer_country
    FROM quotes q
    JOIN customers c ON q.customer_id = c.id
    WHERE q.id = ${id} AND q.org_id = ${orgId}
  `) as QuoteRow[];

  if (!quote) return null;
  const normalized = withIsoQuoteDates(quote);

  const items = (await sql`
    SELECT
      qi.*,
      p.name as product_name,
      p.status as product_status
    FROM quote_items qi
    LEFT JOIN products p ON qi.product_id = p.id
    WHERE qi.quote_id = ${id}
  `) as QuoteItemRow[];

  return { quote: normalized, items };
}

/** The customer of a joined quote row, contact details included. */
function customerOf(quote: QuoteRow) {
  return {
    id: quote.customer_id,
    name: quote.customer_name,
    email: quote.customer_email,
    phone: quote.customer_phone,
    address_line1: quote.customer_address_line1,
    address_line2: quote.customer_address_line2,
    city: quote.customer_city,
    region: quote.customer_region,
    postal_code: quote.customer_postal_code,
    country: quote.customer_country,
    org_id: quote.org_id,
    status: quote.customer_status,
  };
}

export async function fetchingQuotesDb(
  orgId: string,
  page = 1,
  query?: string,
  status?: QuoteStatus,
): Promise<PaginatedValue<Quote>> {
  "use cache";
  cacheTag(`quotes-${orgId}`, `quotes-${orgId}-page-${page}`);

  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }

  const sql = neon(process.env.DATABASE_URL);
  const pageSize = 10;
  const offset = (page - 1) * pageSize;

  const whereClause = query
    ? sql`WHERE q.org_id = ${orgId} AND (${status ?? null}::TEXT IS NULL OR q.status = ${status ?? null}) AND (
        c.name ILIKE ${`%${query}%`} OR
        c.email ILIKE ${`%${query}%`} OR
        q.id::TEXT ILIKE ${`%${query}%`} OR
        (q.quote_prefix || '-' || LPAD(q.quote_number::TEXT, 4, '0')) ILIKE ${`%${query}%`} OR
        q.total::TEXT ILIKE ${`%${query}%`} OR
        q.created_at::TEXT ILIKE ${`%${query}%`}
      )`
    : sql`WHERE q.org_id = ${orgId} AND (${status ?? null}::TEXT IS NULL OR q.status = ${status ?? null})`;

  const [data, countResult] = await Promise.all([
    sql`
      SELECT
        q.*,
        (q.status = 'sent' AND q.valid_until IS NOT NULL AND q.valid_until < CURRENT_DATE) AS expired,
        c.name as customer_name,
        c.email as customer_email
      FROM quotes q
      JOIN customers c ON q.customer_id = c.id
      ${whereClause}
      ORDER BY q.created_at DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `,

    sql`
      SELECT COUNT(*) as total FROM quotes q
      JOIN customers c ON q.customer_id = c.id
      ${whereClause}
    `,
  ]);

  const totalCount = Number(countResult[0].total);
  const totalPages = Math.ceil(totalCount / pageSize);

  const formattedData = data.map((q) => ({
    ...withIsoQuoteDates(q),
    customer: {
      id: q.customer_id,
      name: q.customer_name,
      email: q.customer_email,
      org_id: q.org_id,
    },
  })) as Quote[];

  return {
    data: formattedData,
    currentPage: page,
    totalPages,
    totalCount,
  };
}

export async function searchQuotesDb(
  orgId: string,
  query: string,
): Promise<Quote[]> {
  "use cache";
  cacheTag(`quotes-${orgId}`);

  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }

  const sql = neon(process.env.DATABASE_URL);
  const data = (await sql`
    SELECT
      q.*,
      (q.status = 'sent' AND q.valid_until IS NOT NULL AND q.valid_until < CURRENT_DATE) AS expired,
      c.name as customer_name,
      c.email as customer_email,
      c.status as customer_status
    FROM quotes q
    JOIN customers c ON q.customer_id = c.id
    WHERE q.org_id = ${orgId} AND (
      c.name ILIKE ${`%${query}%`} OR
      c.email ILIKE ${`%${query}%`} OR
      q.id::TEXT ILIKE ${`%${query}%`} OR
      (q.quote_prefix || '-' || LPAD(q.quote_number::TEXT, 4, '0')) ILIKE ${`%${query}%`} OR
      q.total::TEXT ILIKE ${`%${query}%`} OR
      q.created_at::TEXT ILIKE ${`%${query}%`}
    )
    ORDER BY q.created_at DESC
    LIMIT 10
  `) as (Quote & {
    customer_name: string;
    customer_email: string;
    customer_status: "active" | "disabled" | "deleted";
  })[];

  return data.map((q) => ({
    ...withIsoQuoteDates(q),
    customer: {
      id: q.customer_id,
      name: q.customer_name,
      email: q.customer_email,
      org_id: q.org_id,
      status: q.customer_status,
    },
  })) as Quote[];
}

export async function fetchingQuoteByIdDb(
  id: string,
  orgId: string,
): Promise<FullQuote | null> {
  "use cache";
  cacheTag(`quote-${id}`, `quotes-${orgId}`);
  return loadQuoteByIdDb(id, orgId);
}

/**
 * The quote straight from the database, bypassing the cache.
 */
export async function loadQuoteByIdDb(
  id: string,
  orgId: string,
): Promise<FullQuote | null> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);

  const found = await selectQuoteWithItems(sql, id, orgId);
  if (!found) return null;
  const { quote, items } = found;

  const {
    customer_name,
    customer_email,
    customer_status,
    customer_phone,
    customer_address_line1,
    customer_address_line2,
    customer_city,
    customer_region,
    customer_postal_code,
    customer_country,
    ...rest
  } = quote;

  return {
    ...rest,
    customer: customerOf(quote),
    items: items.map(({ product_name, product_status, ...item }) => ({
      ...item,
      product: item.product_id
        ? {
            id: item.product_id,
            name: product_name ?? "",
            price: item.unit_price,
            org_id: quote.org_id,
            status: product_status ?? "deleted",
          }
        : null,
    })),
  };
}

export async function createQuoteDb(
  input: CreateQuoteInput,
  orgId: string,
): Promise<Quote> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const customerId = input.customer_id;

  const taxRate = input.tax_rate ?? 0;
  const totalOverride = input.total_override ?? null;
  const validUntil = input.valid_until ?? null;
  const notes = input.notes?.trim() || null;
  const totalAmount = invoiceTotal(input.items, taxRate, totalOverride);

  const productIds = catalogProductIds(input.items);
  const uniqueProductIdsCount = new Set(productIds).size;

  const results = (await sql`
    WITH valid_customer AS (
      SELECT id FROM customers
      WHERE id = ${customerId}::uuid
      AND status = 'active'
      AND org_id = ${orgId}
    ),
    valid_products AS (
      SELECT id FROM products
      WHERE id = ANY(${productIds}::uuid[])
      AND status = 'active'
      AND org_id = ${orgId}
    ),
    next_number AS (
      INSERT INTO org_settings (org_id, last_quote_number)
      SELECT
        ${orgId},
        COALESCE((SELECT MAX(quote_number) FROM quotes WHERE org_id = ${orgId}), 0) + 1
      FROM valid_customer
      WHERE (SELECT COUNT(*) FROM valid_products) = ${uniqueProductIdsCount}
      ON CONFLICT (org_id) DO UPDATE
      SET last_quote_number = GREATEST(
        org_settings.last_quote_number,
        EXCLUDED.last_quote_number - 1
      ) + 1
      RETURNING last_quote_number, quote_prefix
    ),
    new_quote AS (
      INSERT INTO quotes (customer_id, status, org_id, total, tax_rate, total_override, valid_until, notes, quote_number, quote_prefix)
      SELECT
        valid_customer.id,
        ${input.status},
        ${orgId},
        ${totalAmount},
        ${taxRate},
        ${totalOverride},
        ${validUntil}::date,
        ${notes},
        next_number.last_quote_number,
        next_number.quote_prefix
      FROM valid_customer
      CROSS JOIN next_number
      RETURNING id, customer_id, total, tax_rate, total_override, status, org_id, created_at, valid_until, notes, quote_number, quote_prefix, converted_invoice_id, converted_at
    ),
    inserted_items AS (
      INSERT INTO quote_items (quote_id, product_id, description, quantity, unit_price)
      SELECT
        new_quote.id,
        items.product_id,
        items.description,
        items.quantity,
        items.unit_price
      FROM new_quote
      CROSS JOIN UNNEST(
        ${input.items.map((i) => i.product_id || null)}::uuid[],
        ${input.items.map((i) => i.description || null)}::text[],
        ${input.items.map((i) => i.quantity)}::int[],
        ${input.items.map((i) => i.unit_price)}::numeric[]
      ) AS items(product_id, description, quantity, unit_price)
    )
    SELECT
      nq.*,
      (SELECT COUNT(*) FROM valid_customer) as customer_ok,
      (SELECT COUNT(*) FROM valid_products) as products_ok
    FROM (SELECT 1) d
    LEFT JOIN new_quote nq ON true;
  `) as (Quote & { customer_ok: string; products_ok: string })[];

  const result = results[0];

  if (!result?.id) {
    if (Number(result?.customer_ok) === 0) {
      throw new Error("Customer not found or is disabled");
    }
    if (Number(result?.products_ok) !== uniqueProductIdsCount) {
      throw new Error("One or more products are not found or are disabled");
    }
    throw new Error("Failed to create quote");
  }

  const { customer_ok, products_ok, ...quote } = result;
  return withIsoQuoteDates(quote) as Quote;
}

export async function updateQuoteDb(
  input: UpdateQuoteInput,
  orgId: string,
): Promise<Quote> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const customerId = input.customer_id;

  const taxRate = input.tax_rate ?? 0;
  const totalOverride = input.total_override ?? null;
  const validUntil = input.valid_until ?? null;
  const notes = input.notes?.trim() || null;
  const totalAmount = invoiceTotal(input.items, taxRate, totalOverride);

  const productIds = catalogProductIds(input.items);
  const uniqueProductIdsCount = new Set(productIds).size;

  const results = (await sql`
    WITH existing_quote AS (
      SELECT id, status, converted_invoice_id FROM quotes
      WHERE id = ${input.id} AND org_id = ${orgId}
    ),
    valid_customer AS (
      SELECT id FROM customers
      WHERE id = ${customerId}::uuid
      AND status != 'deleted'
      AND org_id = ${orgId}
    ),
    valid_products AS (
      SELECT id FROM products
      WHERE id = ANY(${productIds}::uuid[])
      AND status != 'deleted'
      AND org_id = ${orgId}
    ),
    updated_quote AS (
      UPDATE quotes
      SET customer_id = (SELECT id FROM valid_customer),
          status = ${input.status},
          total = ${totalAmount},
          tax_rate = ${taxRate},
          total_override = ${totalOverride},
          valid_until = ${validUntil}::date,
          notes = ${notes}
      WHERE id = ${input.id} AND org_id = ${orgId}
      AND status != 'converted'
      AND converted_invoice_id IS NULL
      AND EXISTS (SELECT 1 FROM valid_customer)
      AND (SELECT COUNT(*) FROM valid_products) = ${uniqueProductIdsCount}
      RETURNING id, customer_id, total, tax_rate, total_override, status, org_id, created_at, valid_until, notes, quote_number, quote_prefix, converted_invoice_id, converted_at
    ),
    deleted_items AS (
      DELETE FROM quote_items
      WHERE quote_id IN (SELECT id FROM updated_quote)
    ),
    inserted_items AS (
      INSERT INTO quote_items (quote_id, product_id, description, quantity, unit_price)
      SELECT
        updated_quote.id,
        items.product_id,
        items.description,
        items.quantity,
        items.unit_price
      FROM updated_quote
      CROSS JOIN UNNEST(
        ${input.items.map((i) => i.product_id || null)}::uuid[],
        ${input.items.map((i) => i.description || null)}::text[],
        ${input.items.map((i) => i.quantity)}::int[],
        ${input.items.map((i) => i.unit_price)}::numeric[]
      ) AS items(product_id, description, quantity, unit_price)
    )
    SELECT
      uq.*,
      (SELECT COUNT(*) FROM valid_customer) as customer_ok,
      (SELECT COUNT(*) FROM valid_products) as products_ok,
      (SELECT status FROM existing_quote) as existing_status,
      (SELECT converted_invoice_id FROM existing_quote) as existing_converted_invoice_id
    FROM (SELECT 1) d
    LEFT JOIN updated_quote uq ON true;
  `) as (Quote & {
    customer_ok: string;
    products_ok: string;
    existing_status: QuoteStatus | null;
    existing_converted_invoice_id: string | null;
  })[];

  const result = results[0];

  if (!result?.id) {
    if (
      result?.existing_status === "converted" ||
      result?.existing_converted_invoice_id
    ) {
      throw new Error("Converted quotes cannot be edited");
    }
    if (Number(result?.customer_ok) === 0) {
      throw new Error("Customer not found or is disabled");
    }
    if (Number(result?.products_ok) !== uniqueProductIdsCount) {
      throw new Error("One or more products are not found or are disabled");
    }
    throw new Error("Quote not found or not authorized");
  }

  const {
    customer_ok,
    products_ok,
    existing_status,
    existing_converted_invoice_id,
    ...quote
  } = result;
  return withIsoQuoteDates(quote) as Quote;
}

export async function updateQuoteStatusDb(
  id: string,
  status: QuoteStatus,
  orgId: string,
): Promise<Quote> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const result = await sql`
    UPDATE quotes
    SET status = ${status}
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING *;
  `;
  if (!result[0]) {
    throw new Error("Quote not found or not authorized");
  }
  return withIsoQuoteDates(result[0]) as Quote;
}

export async function deleteQuoteDb(id: string, orgId: string): Promise<Quote> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }

  const sql = neon(process.env.DATABASE_URL);

  await sql`
    DELETE FROM quote_items
    WHERE quote_id = ${id}
    AND quote_id IN (SELECT id FROM quotes WHERE org_id = ${orgId})
  `;

  const result = await sql`
    DELETE FROM quotes
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING *
  `;
  if (!result[0]) {
    throw new Error("Quote not found or not authorized");
  }

  return withIsoQuoteDates(result[0]) as Quote;
}

async function generateQuotePdf(
  quote: QuoteRow,
  items: QuoteItemRow[],
  orgName: string,
  orgImageUrl?: string,
): Promise<Buffer> {
  const doc = new jsPDF();
  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });

  let yOffset = 20;

  // Add Logo if exists
  if (orgImageUrl) {
    try {
      const response = await fetch(orgImageUrl);
      const arrayBuffer = await response.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      doc.addImage(uint8Array, "PNG", 20, yOffset, 30, 30);
      yOffset += 40;
    } catch (e) {
      console.error("Failed to add logo to PDF:", e);
      yOffset += 10;
    }
  }

  // Header
  doc.setFontSize(24);
  doc.text("QUOTE", 105, yOffset, { align: "center" });
  yOffset += 20;

  doc.setFontSize(10);
  doc.text(`From: ${orgName}`, 20, yOffset);
  yOffset += 5;
  doc.text(`Quote #: ${quoteTitle(quote)}`, 20, yOffset);
  yOffset += 5;
  doc.text(
    `Date: ${new Date(quote.created_at).toLocaleDateString()}`,
    20,
    yOffset,
  );
  yOffset += 5;
  doc.text(`Valid Until: ${formatValidUntil(quote.valid_until)}`, 20, yOffset);
  yOffset += 20;

  // Prepared For
  doc.setFontSize(12);
  doc.text("PREPARED FOR:", 20, yOffset);
  yOffset += 5;
  doc.setFontSize(10);
  doc.text(quote.customer_name, 20, yOffset);
  yOffset += 5;
  doc.text(quote.customer_email, 20, yOffset);
  yOffset += 5;
  const customer = customerOf(quote);
  for (const line of [
    ...(customer.phone ? [customer.phone] : []),
    ...addressLines(customer),
  ]) {
    doc.text(line, 20, yOffset);
    yOffset += 5;
  }
  yOffset += 15;

  // Items Table Header
  doc.setFontSize(10);
  doc.text("Description", 20, yOffset);
  doc.text("Qty", 120, yOffset, { align: "center" });
  doc.text("Price", 150, yOffset, { align: "right" });
  doc.text("Amount", 190, yOffset, { align: "right" });
  doc.line(20, yOffset + 2, 190, yOffset + 2);
  yOffset += 10;

  // Items
  for (const item of items) {
    if (yOffset > 270) {
      doc.addPage();
      yOffset = 20;
    }
    doc.text(lineItemName(item), 20, yOffset);
    doc.text(item.quantity.toString(), 120, yOffset, { align: "center" });
    doc.text(fmt.format(item.unit_price), 150, yOffset, { align: "right" });
    doc.text(fmt.format(item.quantity * item.unit_price), 190, yOffset, {
      align: "right",
    });
    yOffset += 10;
  }

  // Footer Total
  doc.line(20, yOffset, 190, yOffset);
  yOffset += 10;

  const { subtotal } = calculateInvoiceTotals(items);
  const taxRate = Number(quote.tax_rate ?? 0);
  const { tax: taxAmount } = calculateInvoiceTotals(items, taxRate);
  const totalAmount = Number(quote.total);

  doc.setFontSize(10);
  doc.text("Subtotal:", 150, yOffset, { align: "right" });
  doc.text(fmt.format(subtotal), 190, yOffset, { align: "right" });
  yOffset += 7;

  if (taxRate > 0) {
    doc.text(`Tax (${taxRate}%):`, 150, yOffset, { align: "right" });
    doc.text(fmt.format(taxAmount), 190, yOffset, { align: "right" });
    yOffset += 7;
  }

  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text("ESTIMATED TOTAL:", 150, yOffset, { align: "right" });
  doc.text(fmt.format(totalAmount), 190, yOffset, { align: "right" });

  if (quote.notes) {
    yOffset += 14;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Notes:", 20, yOffset);
    yOffset += 6;
    doc.text(quote.notes, 20, yOffset, { maxWidth: 170 });
  }

  return Buffer.from(doc.output("arraybuffer"));
}

/** The customer's phone and postal address for the email, or nothing. */
function customerContactHtml(quote: QuoteRow): string {
  const customer = customerOf(quote);
  const lines = [
    ...addressLines(customer),
    ...(customer.phone ? [customer.phone] : []),
  ];
  if (lines.length === 0) return "";
  return `<p style="margin:0 0 24px 0;color:#6b7280;font-size:14px;line-height:1.5;" class="text-muted">${lines.map(escapeHtml).join("<br>")}</p>`;
}

export async function getQuotePdfDb(
  id: string,
  orgId: string,
  orgName: string,
  orgImageUrl?: string,
): Promise<{ pdf: Buffer; quote: Quote } | null> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const found = await selectQuoteWithItems(sql, id, orgId);
  if (!found) return null;
  const pdf = await generateQuotePdf(
    found.quote,
    found.items,
    orgName,
    orgImageUrl,
  );
  return { pdf, quote: found.quote };
}

export async function sendQuoteDb(
  id: string,
  orgId: string,
  orgName: string,
  orgImageUrl?: string,
  adminEmail?: string,
): Promise<Quote> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) {
    throw new Error("AWS SES credentials are not configured");
  }

  const sql = neon(process.env.DATABASE_URL);

  const found = await selectQuoteWithItems(sql, id, orgId);
  if (!found) throw new Error("Quote not found or not authorized");
  const { quote, items } = found;

  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });

  const itemsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #f3f4f6;color:#374151;word-break:break-word;" class="td-desc">${escapeHtml(lineItemName(item))}</td>
        <td style="padding:12px;border-bottom:1px solid #f3f4f6;text-align:center;color:#374151;" class="td-qty">${item.quantity}</td>
        <td style="padding:12px;border-bottom:1px solid #f3f4f6;text-align:right;color:#374151;" class="td-price">${fmt.format(item.unit_price)}</td>
        <td style="padding:12px;border-bottom:1px solid #f3f4f6;text-align:right;font-weight:600;color:#111827;" class="td-amt">${fmt.format(item.quantity * item.unit_price)}</td>
      </tr>`,
    )
    .join("");

  const logoHtml = orgImageUrl
    ? `<img src="${escapeHtml(orgImageUrl)}" alt="${escapeHtml(orgName)}" width="48" height="48" style="height:48px;width:48px;border-radius:6px;display:block;margin-bottom:16px;object-fit:cover;background-color:#ffffff !important;color-scheme:only light;" class="logo-img">`
    : "";
  const emailTotals = calculateInvoiceTotals(
    items,
    Number(quote.tax_rate ?? 0),
  );

  const adminEmailHtml = adminEmail
    ? `<p style="color:#6b7280;font-size:14px;margin-top:16px;" class="text-muted">This quote was sent by your organization administrator: <strong>${escapeHtml(adminEmail)}</strong></p>`
    : "";

  const notesHtml = quote.notes
    ? `<div style="margin:0 0 24px 0;padding:16px;background-color:#f9fafb;border-radius:8px;border:1px solid #f3f4f6;"><p style="margin:0 0 6px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:#6b7280;font-weight:700;">Notes</p><p style="margin:0;color:#374151;font-size:14px;line-height:1.5;white-space:pre-line;">${escapeHtml(quote.notes)}</p></div>`
    : "";

  // Questions and approvals go to the organization, never back to the
  // customer's own address. Without an admin email it names the organization.
  const contactTo = adminEmail
    ? `us at <a href="mailto:${escapeHtml(adminEmail)}" style="color:#111827;text-decoration:none;font-weight:600;border-bottom:1px solid #e5e7eb;" class="text-main">${escapeHtml(adminEmail)}</a>`
    : `<strong>${escapeHtml(orgName)}</strong>`;
  const contactHtml = `<p style="color:#9ca3af;font-size:14px;margin:0;line-height:1.6">If you have any questions or would like to approve this quote, please reach out to ${contactTo}.</p>`;

  const html = `
<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <style>
    :root {
      color-scheme: light only;
      supported-color-schemes: light only;
    }
    body, .body-wrapper, .quote-card {
      background-color: #ffffff !important;
      background-image: linear-gradient(#ffffff, #ffffff) !important;
      color: #111827 !important;
    }
    .logo-img {
      background-color: #ffffff !important;
      color-scheme: only light !important;
    }
  </style>
</head>
<body style="margin:0;padding:40px 0;word-spacing:normal;background-color:#ffffff;" class="body-wrapper">
  <div role="article" aria-roledescription="email" lang="en" style="text-size-adjust:100%;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,sans-serif;max-width:600px;width:100%;margin:0 auto;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px 0 rgba(0,0,0,0.1);" class="quote-card">
      <div style="padding:40px;border-bottom:1px solid #f3f4f6" class="border-light card-header">
        ${logoHtml}
        <p style="color:#6b7280;font-size:12px;margin:0 0 4px 0;text-transform:uppercase;letter-spacing:0.05em;font-weight:700;" class="text-muted">Quote from</p>
        <h1 style="color:#111827;font-size:28px;font-weight:800;margin:0;letter-spacing:-0.02em" class="text-main">${escapeHtml(orgName)}</h1>
      </div>
      <div style="padding:40px" class="card-body">
        <p style="color:#6b7280;font-size:13px;margin:0 0 32px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;" class="text-muted">Quote ${escapeHtml(quoteTitle(quote))}<br>Valid Until: ${escapeHtml(formatValidUntil(quote.valid_until, "long"))}</p>
        <p style="margin:0 0 8px 0;font-size:18px;color:#111827" class="text-main">Hi <strong>${escapeHtml(quote.customer_name)}</strong>,</p>
        ${customerContactHtml(quote)}
        <p style="margin:0 0 32px 0;color:#4b5563;line-height:1.6;font-size:16px;">Please find your quote details below and attached as a PDF. ${escapeHtml(quoteValiditySentence(quote.valid_until))} Thank you for considering <strong>${escapeHtml(orgName)}</strong>.</p>

        ${adminEmailHtml}

        <table style="width:100%;border-collapse:collapse;margin:32px 0 32px 0" class="quote-table">
          <thead>
            <tr>
              <th style="padding:12px;text-align:left;font-size:12px;text-transform:uppercase;color:#9ca3af;border-bottom:2px solid #f3f4f6;font-weight:700;letter-spacing:0.05em" class="border-light th-desc">Description</th>
              <th style="padding:12px;text-align:center;font-size:12px;text-transform:uppercase;color:#9ca3af;border-bottom:2px solid #f3f4f6;font-weight:700;letter-spacing:0.05em" class="border-light th-qty">Qty</th>
              <th style="padding:12px;text-align:right;font-size:12px;text-transform:uppercase;color:#9ca3af;border-bottom:2px solid #f3f4f6;font-weight:700;letter-spacing:0.05em" class="border-light th-price">Price</th>
              <th style="padding:12px;text-align:right;font-size:12px;text-transform:uppercase;color:#9ca3af;border-bottom:2px solid #f3f4f6;font-weight:700;letter-spacing:0.05em" class="border-light th-amt">Amount</th>
            </tr>
          </thead>
          <tbody>${itemsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="padding:16px 12px 0 12px;text-align:right;font-size:13px;color:#6b7280;" class="text-muted td-foot-label">Subtotal</td>
              <td style="padding:16px 12px 0 12px;text-align:right;font-size:14px;color:#111827" class="text-main td-foot-value">${fmt.format(emailTotals.subtotal)}</td>
            </tr>
            ${
              Number(quote.tax_rate) > 0
                ? `
            <tr>
              <td colspan="3" style="padding:8px 12px 0 12px;text-align:right;font-size:13px;color:#6b7280;" class="text-muted td-foot-label">Tax (${escapeHtml(quote.tax_rate)}%)</td>
              <td style="padding:8px 12px 0 12px;text-align:right;font-size:14px;color:#111827" class="text-main td-foot-value">${fmt.format(emailTotals.tax)}</td>
            </tr>
            `
                : ""
            }
            <tr>
              <td colspan="3" style="padding:16px 12px 0 12px;text-align:right;font-weight:700;text-transform:uppercase;font-size:13px;color:#6b7280;letter-spacing:0.05em" class="text-muted td-foot-label total-label">Estimated Total</td>
              <td style="padding:16px 12px 0 12px;text-align:right;font-weight:900;font-size:24px;color:#111827" class="text-main td-foot-value total-value">${fmt.format(quote.total as unknown as number)}</td>
            </tr>
          </tfoot>
        </table>

        ${notesHtml}

        <div style="border-top:1px solid #f3f4f6;padding-top:32px;margin-top:32px" class="border-light">
           ${contactHtml}
           <p style="color:#111827;font-size:14px;margin:16px 0 0 0;font-weight:700;" class="text-main">Best regards,<br>${escapeHtml(orgName)}</p>
        </div>
      </div>
    </div>
    <div style="text-align:center;padding:32px 0;">
      <p style="color:#9ca3af;font-size:12px;margin:0;">Sent securely via InvoicePro.</p>
    </div>
  </div>
</body>
</html>
  `;

  const pdfBuffer = await generateQuotePdf(quote, items, orgName, orgImageUrl);
  const pdfBase64 = pdfBuffer.toString("base64");

  const fromEmail = process.env.SES_FROM_EMAIL ?? "invoices@yourdomain.com";
  const subject = `Quote ${quoteTitle(quote)} from ${orgName} \u2013 ${fmt.format(quote.total as unknown as number)}`;
  const filename = `${quoteLabel(quote).replace(/^#/, "quote-")}.pdf`;
  const boundary = `NextPart_${Date.now().toString(16)}`;

  const rawMessage = [
    `From: ${encodeEmailHeader(orgName)} <${fromEmail}>`,
    `To: ${stripHeaderNewlines(quote.customer_email)}`,
    `Subject: ${encodeEmailHeader(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    html,
    "",
    `--${boundary}`,
    `Content-Type: application/pdf; name="${filename}"`,
    `Content-Description: ${filename}`,
    `Content-Disposition: attachment; filename="${filename}"; size=${pdfBuffer.length}`,
    "Content-Transfer-Encoding: base64",
    "",
    pdfBase64.match(/.{1,76}/g)?.join("\n"),
    "",
    `--${boundary}--`,
  ].join("\n");

  const { SESClient, SendRawEmailCommand } = await import(
    "@aws-sdk/client-ses"
  );
  const ses = new SESClient({
    region: process.env.AWS_REGION ?? "us-east-1",
    credentials: { accessKeyId, secretAccessKey },
  });

  await ses.send(
    new SendRawEmailCommand({
      RawMessage: { Data: Buffer.from(rawMessage) },
    }),
  );

  // Move draft quotes to 'sent'; keep already-sent or accepted statuses intact.
  const result = await sql`
    UPDATE quotes
    SET status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING *;
  `;
  if (!result[0]) {
    throw new Error("Quote not found or not authorized");
  }

  return withIsoQuoteDates(result[0]) as Quote;
}

export async function convertQuoteToInvoiceDb(
  id: string,
  orgId: string,
  dueDate?: string | null,
): Promise<ConvertedQuoteResult> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }

  const quote = await loadQuoteByIdDb(id, orgId);
  if (!quote) {
    throw new Error("Quote not found or not authorized");
  }

  if (quote.status === "converted" || quote.converted_invoice_id) {
    throw new Error("Quote has already been converted to an invoice");
  }

  const invoice = await createInvoiceDb(
    {
      customer_id: quote.customer_id,
      status: "draft",
      tax_rate: Number(quote.tax_rate ?? 0),
      total_override:
        quote.total_override !== null && quote.total_override !== undefined
          ? Number(quote.total_override)
          : null,
      due_date: dueDate ?? null,
      items: quote.items.map((item) => ({
        product_id: item.product_id ?? null,
        description: item.description ?? null,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
      })),
    },
    orgId,
  );

  const sql = neon(process.env.DATABASE_URL);
  const updated = await sql`
    UPDATE quotes
    SET status = 'converted',
        converted_invoice_id = ${invoice.id},
        converted_at = NOW()
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING *;
  `;

  if (!updated[0]) {
    throw new Error("Quote not found or not authorized");
  }

  return {
    quote: withIsoQuoteDates(updated[0]) as Quote,
    invoice,
  };
}
