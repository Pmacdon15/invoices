/*
 * Human-readable quote numbers: each organization numbers its quotes
 * 1, 2, 3, ... and shows them with its prefix, padded to four digits
 * (QUO-0042). Past 9999 the number just grows (QUO-12345).
 */

export const DEFAULT_QUOTE_PREFIX = "QUO";

/** The longest prefix allowed, so numbers stay readable on the PDF. */
export const MAX_QUOTE_PREFIX_LENGTH = 12;

/** Letters, digits, dashes and underscores; no spaces. */
export const QUOTE_PREFIX_PATTERN = /^[A-Za-z0-9_-]+$/;

/** "QUO-0042" from 42 and "QUO"; null when the quote has no number yet. */
export function formatQuoteNumber(
  quoteNumber: number | string | null | undefined,
  prefix?: string | null,
): string | null {
  if (quoteNumber === null || quoteNumber === undefined) return null;
  const digits = String(quoteNumber).padStart(4, "0");
  return `${prefix || DEFAULT_QUOTE_PREFIX}-${digits}`;
}

/**
 * How a quote is named on screen: its number, or the start of its ID for
 * one without a number (such as an optimistic row that isn't saved yet).
 */
export function quoteLabel(quote: {
  id: string;
  quote_number?: number | string | null;
  quote_prefix?: string | null;
}): string {
  return (
    formatQuoteNumber(quote.quote_number, quote.quote_prefix) ??
    `#${quote.id.slice(0, 8)}`
  );
}
