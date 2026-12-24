import { z } from "zod";
import {
  INVOICE_PREFIX_PATTERN,
  MAX_INVOICE_PREFIX_LENGTH,
} from "@/lib/invoice-number";
import { ISO_DATE_PATTERN } from "@/lib/payment-terms";
import {
  MAX_QUOTE_PREFIX_LENGTH,
  QUOTE_PREFIX_PATTERN,
} from "@/lib/quote-number";

/** An optional piece of contact detail; blank or missing is stored as NULL. */
const contactField = (max: number) =>
  z.string().trim().max(max, `Must be at most ${max} characters`).nullish();

// --- Customer ---
export const CustomerSchema = z.object({
  id: z.uuid(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.email("Invalid email address"),
  phone: contactField(40),
  address_line1: contactField(200),
  address_line2: contactField(200),
  city: contactField(100),
  region: contactField(100),
  postal_code: contactField(20),
  country: contactField(100),
  org_id: z.string(),
  status: z.enum(["active", "disabled", "deleted"]),
});

export const CreateCustomerSchema = CustomerSchema.omit({
  id: true,
  org_id: true,
});

export const UpdateCustomerSchema = CreateCustomerSchema.extend({
  id: z.string().uuid(),
});

// --- Product ---
export const ProductSchema = z.object({
  id: z.uuid(),
  name: z.string().min(2, "Product name must be at least 2 characters"),
  price: z.coerce.number().positive("Price must be positive"),
  org_id: z.string(),
  status: z.enum(["active", "disabled", "deleted"]),
});

export const CreateProductSchema = ProductSchema.omit({
  id: true,
  org_id: true,
});

export const UpdateProductSchema = CreateProductSchema.extend({
  id: z.string().uuid(),
});

// --- Invoice Item ---
export const InvoiceItemSchema = z.object({
  id: z.uuid(),
  invoice_id: z.uuid(),
  // NULL for a one-off line item, which is named by `description` instead.
  product_id: z.uuid("Please select a product").nullish(),
  description: z
    .string()
    .trim()
    .max(500, "Description must be at most 500 characters")
    .nullish(),
  quantity: z.coerce.number().int().positive("Quantity must be at least 1"),
  unit_price: z.coerce.number().nonnegative("Price cannot be negative"),
  product: ProductSchema.nullish(),
});

export const CreateInvoiceItemSchema = InvoiceItemSchema.omit({
  id: true,
  invoice_id: true,
}).refine((item) => Boolean(item.product_id || item.description), {
  message: "Please select a product",
  path: ["product_id"],
});

// --- Branding ---
export const BrandingSchema = z.object({
  id: z.uuid(),
  org_id: z.string(),
  logo_url: z.string().nullable().optional(),
  created_at: z.string().optional(),
});

export const CreateBrandingSchema = BrandingSchema.omit({
  id: true,
  created_at: true,
});

// --- Invoice ---
export const InvoiceStatusSchema = z.enum(["draft", "sent", "paid"]);

export const IdSchema = z.object({
  id: z.uuid(),
});

export const UpdateInvoiceStatusSchema = z.object({
  id: z.uuid(),
  status: InvoiceStatusSchema,
});

export const InvoiceSchema = z.object({
  id: z.uuid(),
  customer_id: z.uuid("Please select a customer"),
  total: z.coerce.number().nonnegative(),
  tax_rate: z.coerce.number().nonnegative().min(0).max(100).default(0),
  // A manual total that replaces the computed one; NULL means computed.
  total_override: z.coerce
    .number()
    .nonnegative("Total cannot be negative")
    .nullish(),
  status: InvoiceStatusSchema,
  org_id: z.string(),
  created_at: z.string(),
  // The date payment is due (YYYY-MM-DD); NULL means due upon receipt.
  due_date: z.string().nullish(),
  // Sequential per org; shown with the prefix it was numbered with (INV-0042).
  invoice_number: z.coerce.number().int().positive().nullish(),
  invoice_prefix: z.string().nullish(),
  customer: CustomerSchema.optional(),
  items: z.array(InvoiceItemSchema).optional(),
});

export const CreateInvoiceSchema = InvoiceSchema.omit({
  id: true,
  org_id: true,
  created_at: true,
  total: true,
  customer: true,
  items: true,
  invoice_number: true,
  invoice_prefix: true,
}).extend({
  customer_id: z.uuid("Please select a customer"),
  due_date: z
    .string()
    .regex(ISO_DATE_PATTERN, "Due date must be a date (YYYY-MM-DD)")
    .nullish(),
  items: z
    .array(CreateInvoiceItemSchema)
    .min(1, "Invoice must have at least one item"),
});

export const UpdateInvoiceSchema = CreateInvoiceSchema.extend({
  id: z.string().uuid(),
});

// --- Quote ---
export const QuoteStatusSchema = z.enum([
  "draft",
  "sent",
  "accepted",
  "declined",
  "converted",
]);

export const QuoteItemSchema = z.object({
  id: z.uuid(),
  quote_id: z.uuid(),
  // NULL for a one-off line item, which is named by `description` instead.
  product_id: z.uuid("Please select a product").nullish(),
  description: z
    .string()
    .trim()
    .max(500, "Description must be at most 500 characters")
    .nullish(),
  quantity: z.coerce.number().int().positive("Quantity must be at least 1"),
  unit_price: z.coerce.number().nonnegative("Price cannot be negative"),
  product: ProductSchema.nullish(),
});

export const CreateQuoteItemSchema = QuoteItemSchema.omit({
  id: true,
  quote_id: true,
}).refine((item) => Boolean(item.product_id || item.description), {
  message: "Please select a product",
  path: ["product_id"],
});

export const QuoteSchema = z.object({
  id: z.uuid(),
  customer_id: z.uuid("Please select a customer"),
  total: z.coerce.number().nonnegative(),
  tax_rate: z.coerce.number().nonnegative().min(0).max(100).default(0),
  // A manual total that replaces the computed one; NULL means computed.
  total_override: z.coerce
    .number()
    .nonnegative("Total cannot be negative")
    .nullish(),
  status: QuoteStatusSchema,
  org_id: z.string(),
  created_at: z.string(),
  // The date the quote expires (YYYY-MM-DD); NULL means no expiry.
  valid_until: z.string().nullish(),
  notes: z
    .string()
    .trim()
    .max(2000, "Notes must be at most 2000 characters")
    .nullish(),
  // Sequential per org; shown with the prefix it was numbered with (QUO-0042).
  quote_number: z.coerce.number().int().positive().nullish(),
  quote_prefix: z.string().nullish(),
  converted_invoice_id: z.uuid().nullish(),
  converted_at: z.string().nullish(),
  customer: CustomerSchema.optional(),
  items: z.array(QuoteItemSchema).optional(),
});

export const CreateQuoteSchema = QuoteSchema.omit({
  id: true,
  org_id: true,
  created_at: true,
  total: true,
  customer: true,
  items: true,
  quote_number: true,
  quote_prefix: true,
  converted_invoice_id: true,
  converted_at: true,
}).extend({
  customer_id: z.uuid("Please select a customer"),
  valid_until: z
    .string()
    .regex(ISO_DATE_PATTERN, "Valid until must be a date (YYYY-MM-DD)")
    .nullish(),
  items: z
    .array(CreateQuoteItemSchema)
    .min(1, "Quote must have at least one item"),
});

export const UpdateQuoteSchema = CreateQuoteSchema.extend({
  id: z.string().uuid(),
});

export const UpdateQuoteStatusSchema = z.object({
  id: z.uuid(),
  status: QuoteStatusSchema,
});

export const ConvertQuoteSchema = z.object({
  id: z.uuid(),
  due_date: z
    .string()
    .regex(ISO_DATE_PATTERN, "Due date must be a date (YYYY-MM-DD)")
    .nullish(),
});

// --- Organization settings ---
export const InvoicePrefixSchema = z
  .string()
  .trim()
  .min(1, "Prefix can't be empty")
  .max(
    MAX_INVOICE_PREFIX_LENGTH,
    `Prefix must be at most ${MAX_INVOICE_PREFIX_LENGTH} characters`,
  )
  .regex(
    INVOICE_PREFIX_PATTERN,
    "Prefix can only have letters, digits, dashes and underscores",
  );

export const QuotePrefixSchema = z
  .string()
  .trim()
  .min(1, "Prefix can't be empty")
  .max(
    MAX_QUOTE_PREFIX_LENGTH,
    `Prefix must be at most ${MAX_QUOTE_PREFIX_LENGTH} characters`,
  )
  .regex(
    QUOTE_PREFIX_PATTERN,
    "Prefix can only have letters, digits, dashes and underscores",
  );

export const OrgSettingsSchema = z.object({
  org_id: z.string(),
  invoice_prefix: z.string(),
  last_invoice_number: z.coerce.number().int().nonnegative(),
  quote_prefix: z.string().optional(),
  last_quote_number: z.coerce.number().int().nonnegative().optional(),
});
