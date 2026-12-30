import { type NeonQueryFunction, neon } from "@neondatabase/serverless";
import { jsPDF } from "jspdf";
import { cacheTag } from "next/cache";
import type {
  CreateInvoiceInput,
  FullInvoice,
  Invoice,
  PaginatedValue,
  UpdateInvoiceInput,
} from "@/dal/types";
import { addressLines } from "@/lib/address";
import {
  encodeEmailHeader,
  escapeHtml,
  stripHeaderNewlines,
} from "@/lib/email";
import { formatInvoiceNumber, invoiceLabel } from "@/lib/invoice-number";
import {
  calculateInvoiceTotals,
  invoiceTotal,
  lineItemName,
} from "@/lib/invoice-totals";
import {
  formatDueDate,
  paymentDueSentence,
  toIsoDate,
} from "@/lib/payment-terms";

/** The customer columns an invoice view, PDF or email shows. */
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
type ItemRow = {
  id: string;
  invoice_id: string;
  product_id: string | null;
  description: string | null;
  quantity: number;
  unit_price: number;
  product_name: string | null;
  product_status: "active" | "disabled" | "deleted" | null;
};

type InvoiceRow = Invoice & CustomerColumns;

/**
 * The row with its due date as YYYY-MM-DD: Postgres DATE columns come back
 * as Date objects, and the app passes the date around as a string.
 */
function withIsoDueDate<T extends { due_date?: unknown }>(row: T): T {
  if (!(row.due_date instanceof Date)) return row;
  return { ...row, due_date: toIsoDate(row.due_date) };
}

/** What an invoice is called on its PDF and in its email. */
function invoiceTitle(invoice: Invoice): string {
  return (
    formatInvoiceNumber(invoice.invoice_number, invoice.invoice_prefix) ??
    invoice.id
  );
}

async function selectInvoiceWithItems(
  sql: NeonQueryFunction<false, false>,
  id: string,
  orgId: string,
): Promise<{ invoice: InvoiceRow; items: ItemRow[] } | null> {
  const [invoice] = (await sql`
    SELECT
      i.*,
      (i.status = 'sent' AND i.due_date IS NOT NULL AND i.due_date < CURRENT_DATE) AS overdue,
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
    FROM invoices i
    JOIN customers c ON i.customer_id = c.id
    WHERE i.id = ${id} AND i.org_id = ${orgId}
  `) as InvoiceRow[];

  if (!invoice) return null;
  const normalized = withIsoDueDate(invoice);

  const items = (await sql`
    SELECT
      ii.*,
      p.name as product_name,
      p.status as product_status
    FROM invoice_items ii
    LEFT JOIN products p ON ii.product_id = p.id
    WHERE ii.invoice_id = ${id}
  `) as ItemRow[];

  return { invoice: normalized, items };
}

/** The customer of a joined invoice row, contact details included. */
function customerOf(invoice: InvoiceRow) {
  return {
    id: invoice.customer_id,
    name: invoice.customer_name,
    email: invoice.customer_email,
    phone: invoice.customer_phone,
    address_line1: invoice.customer_address_line1,
    address_line2: invoice.customer_address_line2,
    city: invoice.customer_city,
    region: invoice.customer_region,
    postal_code: invoice.customer_postal_code,
    country: invoice.customer_country,
    org_id: invoice.org_id,
    status: invoice.customer_status,
  };
}

export async function fetchingInvoicesDb(
  orgId: string,
  page: number = 1,
  query?: string,
  status?: Invoice["status"],
): Promise<PaginatedValue<Invoice>> {
  "use cache";
  // Including the page in the tag ensures specific pages can be purged or cached independently
  cacheTag(`invoices-${orgId}`, `invoices-${orgId}-page-${page}`);

  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }

  const sql = neon(process.env.DATABASE_URL);
  const pageSize = 10;
  const offset = (page - 1) * pageSize;

  const whereClause = query
    ? sql`WHERE i.org_id = ${orgId} AND (${status ?? null}::TEXT IS NULL OR i.status = ${status ?? null}) AND (
        c.name ILIKE ${`%${query}%`} OR 
        c.email ILIKE ${`%${query}%`} OR 
        i.id::TEXT ILIKE ${`%${query}%`} OR 
        (i.invoice_prefix || '-' || LPAD(i.invoice_number::TEXT, 4, '0')) ILIKE ${`%${query}%`} OR 
        i.total::TEXT ILIKE ${`%${query}%`} OR 
        i.created_at::TEXT ILIKE ${`%${query}%`}
      )`
    : sql`WHERE i.org_id = ${orgId} AND (${status ?? null}::TEXT IS NULL OR i.status = ${status ?? null})`;

  const [data, countResult] = await Promise.all([
    sql`
      SELECT 
        i.*,
        (i.status = 'sent' AND i.due_date IS NOT NULL AND i.due_date < CURRENT_DATE) AS overdue,
        c.name as customer_name,
        c.email as customer_email
      FROM invoices i 
      JOIN customers c ON i.customer_id = c.id
      ${whereClause}
      ORDER BY i.created_at DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `,

    sql`
      SELECT COUNT(*) as total FROM invoices i
      JOIN customers c ON i.customer_id = c.id
      ${whereClause}
    `,
  ]);

  const totalCount = Number(countResult[0].total);
  const totalPages = Math.ceil(totalCount / pageSize);

  // Map the flat SQL result into the nested Invoice object structure
  const formattedData = data.map((inv) => ({
    ...withIsoDueDate(inv),
    customer: {
      id: inv.customer_id,
      name: inv.customer_name,
      email: inv.customer_email,
      org_id: inv.org_id,
    },
  })) as Invoice[];

  return {
    data: formattedData,
    currentPage: page,
    totalPages: totalPages,
    totalCount: totalCount,
  };
}

export async function searchInvoicesDb(
  orgId: string,
  query: string,
): Promise<Invoice[]> {
  "use cache";
  cacheTag(`invoices-${orgId}`);

  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }

  const sql = neon(process.env.DATABASE_URL);
  const data = (await sql`
    SELECT 
      i.*,
      (i.status = 'sent' AND i.due_date IS NOT NULL AND i.due_date < CURRENT_DATE) AS overdue,
      c.name as customer_name,
      c.email as customer_email,
      c.status as customer_status
    FROM invoices i 
    JOIN customers c ON i.customer_id = c.id
    WHERE i.org_id = ${orgId} AND (
      c.name ILIKE ${`%${query}%`} OR 
      c.email ILIKE ${`%${query}%`} OR 
      i.id::TEXT ILIKE ${`%${query}%`} OR 
      (i.invoice_prefix || '-' || LPAD(i.invoice_number::TEXT, 4, '0')) ILIKE ${`%${query}%`} OR 
      i.total::TEXT ILIKE ${`%${query}%`} OR 
      i.created_at::TEXT ILIKE ${`%${query}%`}
    )
    ORDER BY i.created_at DESC
    LIMIT 10
  `) as (Invoice & {
    customer_name: string;
    customer_email: string;
    customer_status: "active" | "disabled" | "deleted";
  })[];

  return data.map((inv) => ({
    ...withIsoDueDate(inv),
    customer: {
      id: inv.customer_id,
      name: inv.customer_name,
      email: inv.customer_email,
      org_id: inv.org_id,
      status: inv.customer_status,
    },
  })) as Invoice[];
}

export async function fetchingInvoiceByIdDb(
  id: string,
  orgId: string,
): Promise<FullInvoice | null> {
  "use cache";
  // The org tag too: a customer or product edit changes what invoices show.
  cacheTag(`invoice-${id}`, `invoices-${orgId}`);
  return loadInvoiceByIdDb(id, orgId);
}

/**
 * The invoice straight from the database, bypassing the cache. The MCP server
 * reads with this right after a change, in the same request, where the cached
 * copy could still be the old one.
 */
export async function loadInvoiceByIdDb(
  id: string,
  orgId: string,
): Promise<FullInvoice | null> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);

  const found = await selectInvoiceWithItems(sql, id, orgId);
  if (!found) return null;
  const { invoice, items } = found;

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
  } = invoice;

  return {
    ...rest,
    customer: customerOf(invoice),
    items: items.map(({ product_name, product_status, ...item }) => ({
      ...item,
      product: item.product_id
        ? {
            id: item.product_id,
            name: product_name ?? "",
            price: item.unit_price,
            org_id: invoice.org_id,
            status: product_status ?? "deleted",
          }
        : null,
    })),
  };
}
export async function createInvoiceDb(
  input: CreateInvoiceInput,
  orgId: string,
): Promise<Invoice> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const customerId = input.customer_id;

  const taxRate = input.tax_rate ?? 0;
  const totalOverride = input.total_override ?? null;
  const dueDate = input.due_date ?? null;
  const totalAmount = invoiceTotal(input.items, taxRate, totalOverride);

  // One-off line items have no product to check.
  const productIds = catalogProductIds(input.items);
  const uniqueProductIdsCount = new Set(productIds).size;

  // The invoice number comes from the org's counter in org_settings, bumped in
  // the same statement: the upsert locks the org's row, so concurrent creates
  // take turns and never share a number (the unique (org_id, invoice_number)
  // index backs that up). It only runs when the invoice will be inserted, so
  // a rejected invoice doesn't use up a number. GREATEST keeps the counter
  // past any number already in use.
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
      INSERT INTO org_settings (org_id, last_invoice_number)
      SELECT
        ${orgId},
        COALESCE((SELECT MAX(invoice_number) FROM invoices WHERE org_id = ${orgId}), 0) + 1
      FROM valid_customer
      WHERE (SELECT COUNT(*) FROM valid_products) = ${uniqueProductIdsCount}
      ON CONFLICT (org_id) DO UPDATE
      SET last_invoice_number = GREATEST(
        org_settings.last_invoice_number,
        EXCLUDED.last_invoice_number - 1
      ) + 1
      RETURNING last_invoice_number, invoice_prefix
    ),
    new_invoice AS (
      INSERT INTO invoices (customer_id, status, org_id, total, tax_rate, total_override, due_date, invoice_number, invoice_prefix)
      SELECT 
        valid_customer.id, 
        ${input.status}, 
        ${orgId}, 
        ${totalAmount},
        ${taxRate},
        ${totalOverride},
        ${dueDate}::date,
        next_number.last_invoice_number,
        next_number.invoice_prefix
      FROM valid_customer
      CROSS JOIN next_number
      RETURNING id, customer_id, total, tax_rate, total_override, status, org_id, created_at, due_date, invoice_number, invoice_prefix
    ),
    inserted_items AS (
      INSERT INTO invoice_items (invoice_id, product_id, description, quantity, unit_price)
      SELECT 
        new_invoice.id, 
        items.product_id, 
        items.description,
        items.quantity, 
        items.unit_price
      FROM new_invoice
      CROSS JOIN UNNEST(
        ${input.items.map((i) => i.product_id || null)}::uuid[],
        ${input.items.map((i) => i.description || null)}::text[],
        ${input.items.map((i) => i.quantity)}::int[],
        ${input.items.map((i) => i.unit_price)}::numeric[]
      ) AS items(product_id, description, quantity, unit_price)
    )
    SELECT 
      ni.*,
      (SELECT COUNT(*) FROM valid_customer) as customer_ok,
      (SELECT COUNT(*) FROM valid_products) as products_ok
    FROM (SELECT 1) d
    LEFT JOIN new_invoice ni ON true;
  `) as (Invoice & { customer_ok: string; products_ok: string })[];

  const result = results[0];

  if (!result.id) {
    if (Number(result?.customer_ok) === 0) {
      throw new Error("Customer not found or is disabled");
    }
    if (Number(result?.products_ok) !== uniqueProductIdsCount) {
      throw new Error("One or more products are not found or are disabled");
    }
    throw new Error("Failed to create invoice");
  }

  // Remove the extra properties before returning
  const { customer_ok, products_ok, ...invoice } = result;
  return withIsoDueDate(invoice) as Invoice;
}

export async function deleteInvoiceDb(
  id: string,
  orgId: string,
): Promise<Invoice> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }

  const sql = neon(process.env.DATABASE_URL);

  await sql`
    DELETE FROM invoice_items 
    WHERE invoice_id = ${id} 
    AND invoice_id IN (SELECT id FROM invoices WHERE org_id = ${orgId})
  `;

  const result = await sql`
    DELETE FROM invoices 
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING *
  `;
  if (!result[0]) {
    throw new Error(`Invoice not found or not authorized`);
  }

  return withIsoDueDate(result[0]) as Invoice;
}
export async function updateInvoiceStatusDb(
  id: string,
  status: "draft" | "sent" | "paid",
  orgId: string,
): Promise<Invoice> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const result = await sql`
    UPDATE invoices 
    SET status = ${status}
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING *;
  `;
  if (!result[0]) {
    throw new Error("Invoice not found or not authorized");
  }
  return withIsoDueDate(result[0]) as Invoice;
}

/** The catalog product IDs on an invoice; one-off items have none. */
function catalogProductIds(items: { product_id?: string | null }[]): string[] {
  return items
    .map((i) => i.product_id)
    .filter((id): id is string => Boolean(id));
}

async function generateInvoicePdf(
  invoice: InvoiceRow,
  items: ItemRow[],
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
      // We assume it's a common image format. jsPDF handles most if given as bytes.
      doc.addImage(uint8Array, "PNG", 20, yOffset, 30, 30);
      yOffset += 40;
    } catch (e) {
      console.error("Failed to add logo to PDF:", e);
      yOffset += 10;
    }
  }

  // Header
  doc.setFontSize(24);
  doc.text("INVOICE", 105, yOffset, { align: "center" });
  yOffset += 20;

  doc.setFontSize(10);
  doc.text(`From: ${orgName}`, 20, yOffset);
  yOffset += 5;
  doc.text(`Invoice #: ${invoiceTitle(invoice)}`, 20, yOffset);
  yOffset += 5;
  doc.text(
    `Date: ${new Date(invoice.created_at).toLocaleDateString()}`,
    20,
    yOffset,
  );
  yOffset += 5;
  doc.text(`Due: ${formatDueDate(invoice.due_date)}`, 20, yOffset);
  yOffset += 20;

  // Billed To
  doc.setFontSize(12);
  doc.text("BILLED TO:", 20, yOffset);
  yOffset += 5;
  doc.setFontSize(10);
  doc.text(invoice.customer_name, 20, yOffset);
  yOffset += 5;
  doc.text(invoice.customer_email, 20, yOffset);
  yOffset += 5;
  const customer = customerOf(invoice);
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
  const taxRate = Number(invoice.tax_rate ?? 0);
  const { tax: taxAmount } = calculateInvoiceTotals(items, taxRate);
  const totalAmount = Number(invoice.total);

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
  doc.text("TOTAL DUE:", 150, yOffset, { align: "right" });
  doc.text(fmt.format(totalAmount), 190, yOffset, { align: "right" });

  return Buffer.from(doc.output("arraybuffer"));
}

/** The customer's phone and postal address for the email, or nothing. */
function customerContactHtml(invoice: InvoiceRow): string {
  const customer = customerOf(invoice);
  const lines = [
    ...addressLines(customer),
    ...(customer.phone ? [customer.phone] : []),
  ];
  if (lines.length === 0) return "";
  return `<p style="margin:0 0 24px 0;color:#6b7280;font-size:14px;line-height:1.5;" class="text-muted">${lines.map(escapeHtml).join("<br>")}</p>`;
}

/**
 * The invoice as a PDF (the same document the email attaches), for the MCP
 * server to hand to the assistant. Null when the invoice isn't the org's.
 */
export async function getInvoicePdfDb(
  id: string,
  orgId: string,
  orgName: string,
  orgImageUrl?: string,
): Promise<{ pdf: Buffer; invoice: Invoice } | null> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const found = await selectInvoiceWithItems(sql, id, orgId);
  if (!found) return null;
  const pdf = await generateInvoicePdf(
    found.invoice,
    found.items,
    orgName,
    orgImageUrl,
  );
  return { pdf, invoice: found.invoice };
}

export async function sendInvoiceDb(
  id: string,
  orgId: string,
  orgName: string,
  orgImageUrl?: string,
  adminEmail?: string,
): Promise<Invoice> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) {
    throw new Error("AWS SES credentials are not configured");
  }

  const sql = neon(process.env.DATABASE_URL);

  // Fetch the full invoice with customer + items
  const found = await selectInvoiceWithItems(sql, id, orgId);
  if (!found) throw new Error("Invoice not found or not authorized");
  const { invoice, items } = found;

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
    Number(invoice.tax_rate ?? 0),
  );

  const adminEmailHtml = adminEmail
    ? `<p style="color:#6b7280;font-size:14px;margin-top:16px;" class="text-muted">This invoice was sent by your organization administrator: <strong>${escapeHtml(adminEmail)}</strong></p>`
    : "";

  // Questions go to the organization, never back to the customer's own
  // address. Without an admin email the sentence names the organization.
  const contactTo = adminEmail
    ? `us at <a href="mailto:${escapeHtml(adminEmail)}" style="color:#111827;text-decoration:none;font-weight:600;border-bottom:1px solid #e5e7eb;" class="text-main">${escapeHtml(adminEmail)}</a>`
    : `<strong>${escapeHtml(orgName)}</strong>`;
  const contactHtml = `<p style="color:#9ca3af;font-size:14px;margin:0;line-height:1.6">If you have any questions or require further assistance, please don't hesitate to reach out to ${contactTo}.</p>`;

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
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    :root {
      color-scheme: light only;
      supported-color-schemes: light only;
    }
    
    /* Force light mode background and text colors */
    body, .body-wrapper, .invoice-card {
      background-color: #ffffff !important;
      background-image: linear-gradient(#ffffff, #ffffff) !important;
      color: #111827 !important;
    }

    /* Prevent Gmail from inverting colors */
    u + .body-wrapper {
      background-color: #ffffff !important;
      color: #111827 !important;
    }

    /* Target Outlook.com dark mode */
    [data-ogsc] body, [data-ogsc] .body-wrapper, [data-ogsc] .invoice-card {
      background-color: #ffffff !important;
      background-image: linear-gradient(#ffffff, #ffffff) !important;
      color: #111827 !important;
    }

    /* Aggressive logo fix */
    .logo-img {
      background-color: #ffffff !important;
      color-scheme: only light !important;
    }
    
    @media (prefers-color-scheme: dark) {
      body, .body-wrapper, .invoice-card {
        background-color: #ffffff !important;
        background-image: linear-gradient(#ffffff, #ffffff) !important;
        color: #111827 !important;
      }
      .logo-img {
        background-color: #ffffff !important;
        color-scheme: only light !important;
      }
      .text-muted { color: #6b7280 !important; }
      .text-main { color: #111827 !important; }
      .border-light { border-color: #f3f4f6 !important; }
    }

    /* Responsive Overrides */
    @media screen and (max-width: 600px) {
      .body-wrapper {
        padding: 16px 8px !important;
      }
      .invoice-card {
        border-radius: 8px !important;
        border: 1px solid #e5e7eb !important;
      }
      .card-header {
        padding: 24px 16px !important;
      }
      .card-body {
        padding: 24px 16px !important;
      }
      .invoice-table {
        margin: 24px 0 !important;
      }
      .invoice-table th {
        padding: 8px 4px !important;
        font-size: 11px !important;
      }
      .invoice-table td {
        padding: 8px 4px !important;
        font-size: 13px !important;
      }
      .td-desc, .th-desc {
        padding-left: 0 !important;
      }
      .td-amt, .th-amt {
        padding-right: 0 !important;
      }
      .td-foot-label, .td-foot-value {
        padding: 12px 4px 0 4px !important;
      }
      .total-label {
        font-size: 12px !important;
      }
      .total-value {
        font-size: 20px !important;
      }
    }
  </style>
</head>
<body style="margin:0;padding:40px 0;word-spacing:normal;background-color:#ffffff;" class="body-wrapper">
  <div role="article" aria-roledescription="email" lang="en" style="text-size-adjust:100%;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,sans-serif;max-width:600px;width:100%;margin:0 auto;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px 0 rgba(0,0,0,0.1);" class="invoice-card">
      <div style="padding:40px;border-bottom:1px solid #f3f4f6" class="border-light card-header">
        ${logoHtml}
        <p style="color:#6b7280;font-size:12px;margin:0 0 4px 0;text-transform:uppercase;letter-spacing:0.05em;font-weight:700;" class="text-muted">Invoice from</p>
        <h1 style="color:#111827;font-size:28px;font-weight:800;margin:0;letter-spacing:-0.02em" class="text-main">${escapeHtml(orgName)}</h1>
      </div>
      <div style="padding:40px" class="card-body">
        <p style="color:#6b7280;font-size:13px;margin:0 0 32px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;" class="text-muted">Invoice ${escapeHtml(invoiceTitle(invoice))}<br>Due: ${escapeHtml(formatDueDate(invoice.due_date, "long"))}</p>
        <p style="margin:0 0 8px 0;font-size:18px;color:#111827" class="text-main">Hi <strong>${escapeHtml(invoice.customer_name)}</strong>,</p>
        ${customerContactHtml(invoice)}
        <p style="margin:0 0 40px 0;color:#4b5563;line-height:1.6;font-size:16px;">Please find your invoice details below and attached as a PDF. ${escapeHtml(paymentDueSentence(invoice.due_date))} Thank you for choosing <strong>${escapeHtml(orgName)}</strong>.</p>
        
        ${adminEmailHtml}

        <table style="width:100%;border-collapse:collapse;margin:32px 0 40px 0" class="invoice-table">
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
              Number(invoice.tax_rate) > 0
                ? `
            <tr>
              <td colspan="3" style="padding:8px 12px 0 12px;text-align:right;font-size:13px;color:#6b7280;" class="text-muted td-foot-label">Tax (${escapeHtml(invoice.tax_rate)}%)</td>
              <td style="padding:8px 12px 0 12px;text-align:right;font-size:14px;color:#111827" class="text-main td-foot-value">${fmt.format(emailTotals.tax)}</td>
            </tr>
            `
                : ""
            }
            <tr>
              <td colspan="3" style="padding:16px 12px 0 12px;text-align:right;font-weight:700;text-transform:uppercase;font-size:13px;color:#6b7280;letter-spacing:0.05em" class="text-muted td-foot-label total-label">Total Due</td>
              <td style="padding:16px 12px 0 12px;text-align:right;font-weight:900;font-size:24px;color:#111827" class="text-main td-foot-value total-value">${fmt.format(invoice.total as unknown as number)}</td>
            </tr>
          </tfoot>
        </table>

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

  const pdfBuffer = await generateInvoicePdf(
    invoice,
    items,
    orgName,
    orgImageUrl,
  );
  const pdfBase64 = pdfBuffer.toString("base64");

  const fromEmail = process.env.SES_FROM_EMAIL ?? "invoices@yourdomain.com";
  const subject = `Invoice ${invoiceTitle(invoice)} from ${orgName} \u2013 ${fmt.format(invoice.total as unknown as number)}`;
  const filename = `${invoiceLabel(invoice).replace(/^#/, "invoice-")}.pdf`;
  const boundary = `NextPart_${Date.now().toString(16)}`;

  const rawMessage = [
    `From: ${encodeEmailHeader(orgName)} <${fromEmail}>`,
    `To: ${stripHeaderNewlines(invoice.customer_email)}`,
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

  // Update status to 'sent'
  const result = await sql`
    UPDATE invoices
    SET status = 'sent'
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING *;
  `;
  if (!result[0]) {
    throw new Error("Invoice not found or not authorized");
  }

  return withIsoDueDate(result[0]) as Invoice;
}

export async function getMonthlyInvoiceCount(orgId: string): Promise<number> {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const sql = neon(String(process.env.DATABASE_URL));
  // Example using a standard Postgres client or Drizzle
  const result = await sql`
    SELECT count(*) as count 
    FROM invoices 
    WHERE org_id = ${orgId} 
    AND created_at >= ${startOfMonth.toISOString()}
  `;

  return Number(result[0]?.count ?? 0);
}

export async function updateInvoiceDb(
  input: UpdateInvoiceInput,
  orgId: string,
): Promise<Invoice> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const customerId = input.customer_id;

  const taxRate = input.tax_rate ?? 0;
  const totalOverride = input.total_override ?? null;
  const dueDate = input.due_date ?? null;
  const totalAmount = invoiceTotal(input.items, taxRate, totalOverride);

  // One-off line items have no product to check.
  const productIds = catalogProductIds(input.items);
  const uniqueProductIdsCount = new Set(productIds).size;

  // The customer and every product must belong to the caller's org (and not be
  // deleted) before the invoice is touched; otherwise an invoice could be
  // pointed at another org's records and leak them via the invoice view/email.
  const results = (await sql`
    WITH valid_customer AS (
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
    updated_invoice AS (
      UPDATE invoices
      SET customer_id = (SELECT id FROM valid_customer),
          status = ${input.status},
          total = ${totalAmount},
          tax_rate = ${taxRate},
          total_override = ${totalOverride},
          due_date = ${dueDate}::date
      WHERE id = ${input.id} AND org_id = ${orgId}
      AND EXISTS (SELECT 1 FROM valid_customer)
      AND (SELECT COUNT(*) FROM valid_products) = ${uniqueProductIdsCount}
      RETURNING id, customer_id, total, tax_rate, total_override, status, org_id, created_at, due_date, invoice_number, invoice_prefix
    ),
    deleted_items AS (
      DELETE FROM invoice_items
      WHERE invoice_id IN (SELECT id FROM updated_invoice)
    ),
    inserted_items AS (
      INSERT INTO invoice_items (invoice_id, product_id, description, quantity, unit_price)
      SELECT 
        updated_invoice.id, 
        items.product_id, 
        items.description,
        items.quantity, 
        items.unit_price
      FROM updated_invoice
      CROSS JOIN UNNEST(
        ${input.items.map((i) => i.product_id || null)}::uuid[],
        ${input.items.map((i) => i.description || null)}::text[],
        ${input.items.map((i) => i.quantity)}::int[],
        ${input.items.map((i) => i.unit_price)}::numeric[]
      ) AS items(product_id, description, quantity, unit_price)
    )
    SELECT
      ui.*,
      (SELECT COUNT(*) FROM valid_customer) as customer_ok,
      (SELECT COUNT(*) FROM valid_products) as products_ok
    FROM (SELECT 1) d
    LEFT JOIN updated_invoice ui ON true;
  `) as (Invoice & { customer_ok: string; products_ok: string })[];

  const result = results[0];

  if (!result?.id) {
    if (Number(result?.customer_ok) === 0) {
      throw new Error("Customer not found or is disabled");
    }
    if (Number(result?.products_ok) !== uniqueProductIdsCount) {
      throw new Error("One or more products are not found or are disabled");
    }
    throw new Error("Invoice not found or not authorized");
  }

  const { customer_ok, products_ok, ...invoice } = result;
  return withIsoDueDate(invoice) as Invoice;
}
