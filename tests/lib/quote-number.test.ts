import { describe, expect, it } from "vitest";
import {
  DEFAULT_QUOTE_PREFIX,
  formatQuoteNumber,
  quoteLabel,
} from "@/lib/quote-number";

describe("formatQuoteNumber", () => {
  it("pads the number to four digits after the prefix", () => {
    expect(formatQuoteNumber(42, "QUO")).toBe("QUO-0042");
    expect(formatQuoteNumber("7", "EST")).toBe("EST-0007");
    expect(formatQuoteNumber(12345, "QUO")).toBe("QUO-12345");
  });

  it("uses the default prefix when there's none", () => {
    expect(DEFAULT_QUOTE_PREFIX).toBe("QUO");
    expect(formatQuoteNumber(1)).toBe("QUO-0001");
    expect(formatQuoteNumber(1, null)).toBe("QUO-0001");
    expect(formatQuoteNumber(1, "")).toBe("QUO-0001");
  });

  it("is null without a number", () => {
    expect(formatQuoteNumber(null, "QUO")).toBeNull();
    expect(formatQuoteNumber(undefined)).toBeNull();
  });
});

describe("quoteLabel", () => {
  it("is the number, or the start of the ID without one", () => {
    expect(
      quoteLabel({
        id: "abcdef12-3456",
        quote_number: 3,
        quote_prefix: "EST",
      }),
    ).toBe("EST-0003");
    expect(quoteLabel({ id: "abcdef12-3456" })).toBe("#abcdef12");
  });
});
