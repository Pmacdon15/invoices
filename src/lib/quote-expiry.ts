import type { QuoteStatus } from "@/dal/types";
import { addDays, formatIsoDate, toIsoDate } from "@/lib/payment-terms";

/*
 * Quote validity & expiration helpers: quotes store an optional `valid_until`
 * date (YYYY-MM-DD, or NULL for no expiry). A sent quote whose `valid_until`
 * date is before today displays as "expired" without mutating stored status.
 */

export const QUOTE_VALIDITY_PRESETS = [
  "none",
  "7",
  "14",
  "30",
  "60",
  "custom",
] as const;

export type QuoteValidityPreset = (typeof QUOTE_VALIDITY_PRESETS)[number];

export const QUOTE_VALIDITY_LABELS: Record<QuoteValidityPreset, string> = {
  none: "No expiry",
  "7": "7 days",
  "14": "14 days",
  "30": "30 days",
  "60": "60 days",
  custom: "Custom date",
};

const VALIDITY_DAYS = {
  "7": 7,
  "14": 14,
  "30": 30,
  "60": 60,
} as const;

export type DisplayQuoteStatus = QuoteStatus | "expired";

/**
 * The valid-until date for a preset, counted from the quote date: null for no
 * expiry, and the given date for a custom expiry date.
 */
export function validUntilForPreset(
  preset: QuoteValidityPreset,
  quoteDate: string,
  customDate?: string | null,
): string | null {
  if (preset === "none") return null;
  if (preset === "custom") return customDate || null;
  return addDays(quoteDate, VALIDITY_DAYS[preset]);
}

/** The preset a stored valid_until date corresponds to, given the quote date. */
export function presetForValidUntil(
  validUntil: string | null | undefined,
  quoteDate: string,
): QuoteValidityPreset {
  if (!validUntil) return "none";
  if (validUntil === addDays(quoteDate, VALIDITY_DAYS["7"])) return "7";
  if (validUntil === addDays(quoteDate, VALIDITY_DAYS["14"])) return "14";
  if (validUntil === addDays(quoteDate, VALIDITY_DAYS["30"])) return "30";
  if (validUntil === addDays(quoteDate, VALIDITY_DAYS["60"])) return "60";
  return "custom";
}

/** When the quote expires, for display: "Dec 11, 2026" or "No expiry". */
export function formatValidUntil(
  validUntil: Date | string | null | undefined,
  month: "short" | "long" = "short",
): string {
  const iso = toIsoDate(validUntil);
  return iso ? formatIsoDate(iso, month) : "No expiry";
}

/** The email's quote validity sentence. */
export function quoteValiditySentence(
  validUntil: Date | string | null | undefined,
): string {
  const iso = toIsoDate(validUntil);
  return iso
    ? `This quote is valid until ${formatIsoDate(iso, "long")}.`
    : "This quote has no expiration date.";
}

/**
 * Whether a quote is expired. Only counts while its status is "sent" and its
 * valid_until date is strictly before today (or flagged expired by the DB).
 */
export function isQuoteExpired(
  quote: {
    status: QuoteStatus;
    valid_until?: Date | string | null;
    expired?: boolean;
  },
  today?: Date | string,
): boolean {
  if (quote.status !== "sent") return false;
  if (today === undefined && typeof quote.expired === "boolean") {
    return quote.expired;
  }
  const validIso = toIsoDate(quote.valid_until);
  if (!validIso) return false;
  const todayIso =
    today === undefined
      ? new Date().toISOString().slice(0, 10)
      : toIsoDate(today);
  return Boolean(todayIso && validIso < todayIso);
}

/** The status to display: "expired" for a sent quote past its valid_until date. */
export function displayQuoteStatus(
  quote: {
    status: QuoteStatus;
    valid_until?: Date | string | null;
    expired?: boolean;
  },
  today?: Date | string,
): DisplayQuoteStatus {
  return isQuoteExpired(quote, today) ? "expired" : quote.status;
}
