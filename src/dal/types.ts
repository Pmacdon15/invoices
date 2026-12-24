import type { z } from "zod";
import type {
  BrandingSchema,
  ConvertQuoteSchema,
  CreateBrandingSchema,
  CreateCustomerSchema,
  CreateInvoiceSchema,
  CreateProductSchema,
  CreateQuoteSchema,
  CustomerSchema,
  InvoiceItemSchema,
  InvoiceSchema,
  OrgSettingsSchema,
  ProductSchema,
  QuoteItemSchema,
  QuoteSchema,
  QuoteStatusSchema,
} from "./schema";

export type Customer = z.infer<typeof CustomerSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type InvoiceItem = z.infer<typeof InvoiceItemSchema>;
export type Invoice = z.infer<typeof InvoiceSchema> & {
  /** Derived on read: sent and past its due date (see src/lib/overdue.ts). */
  overdue?: boolean;
};
export type QuoteStatus = z.infer<typeof QuoteStatusSchema>;
export type QuoteItem = z.infer<typeof QuoteItemSchema>;
export type Quote = z.infer<typeof QuoteSchema> & {
  /** Derived on read: sent and past its valid_until date (see src/lib/quote-expiry.ts). */
  expired?: boolean;
};
export type Branding = z.infer<typeof BrandingSchema>;
export type OrgSettings = z.infer<typeof OrgSettingsSchema>;

export type FullInvoiceItem = InvoiceItem & {
  /** The catalog product, or null for a one-off line item. */
  product: Product | null;
};

export type FullInvoice = Invoice & {
  customer: Customer;
  items: FullInvoiceItem[];
};

export type FullQuoteItem = QuoteItem & {
  /** The catalog product, or null for a one-off line item. */
  product: Product | null;
};

export type FullQuote = Quote & {
  customer: Customer;
  items: FullQuoteItem[];
};

export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;
export type UpdateCustomerInput = z.infer<
  typeof import("./schema").UpdateCustomerSchema
>;
export type CreateProductInput = z.infer<typeof CreateProductSchema>;
export type UpdateProductInput = z.infer<
  typeof import("./schema").UpdateProductSchema
>;
export type CreateInvoiceInput = z.infer<typeof CreateInvoiceSchema>;
export type UpdateInvoiceInput = z.infer<
  typeof import("./schema").UpdateInvoiceSchema
>;
export type CreateQuoteInput = z.infer<typeof CreateQuoteSchema>;
export type UpdateQuoteInput = z.infer<
  typeof import("./schema").UpdateQuoteSchema
>;
export type ConvertQuoteInput = z.infer<typeof ConvertQuoteSchema>;
export type ConvertedQuoteResult = {
  quote: Quote;
  invoice: Invoice;
};
export type CreateBrandingInput = z.infer<typeof CreateBrandingSchema>;

export type Result<T> =
  | { data: T; error: null }
  | { data: null; error: string };

export interface PaginatedValue<T> {
  data: T[];
  currentPage: number;
  totalPages: number;
  totalCount: number;
}
