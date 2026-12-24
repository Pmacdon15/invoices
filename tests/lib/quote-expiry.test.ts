import { describe, expect, it, vi } from "vitest";
import {
  displayQuoteStatus,
  formatValidUntil,
  isQuoteExpired,
  presetForValidUntil,
  QUOTE_VALIDITY_LABELS,
  QUOTE_VALIDITY_PRESETS,
  quoteValiditySentence,
  validUntilForPreset,
} from "@/lib/quote-expiry";

describe("quote validity presets", () => {
  it("exposes all expected presets and labels", () => {
    expect(QUOTE_VALIDITY_PRESETS).toEqual([
      "none",
      "7",
      "14",
      "30",
      "60",
      "custom",
    ]);
    expect(QUOTE_VALIDITY_LABELS["30"]).toBe("30 days");
    expect(QUOTE_VALIDITY_LABELS.none).toBe("No expiry");
  });

  it("computes valid_until dates from presets", () => {
    expect(validUntilForPreset("none", "2026-11-11", "2027-01-01")).toBeNull();
    expect(validUntilForPreset("7", "2026-11-11")).toBe("2026-11-18");
    expect(validUntilForPreset("14", "2026-11-11")).toBe("2026-11-25");
    expect(validUntilForPreset("30", "2026-11-11")).toBe("2026-12-11");
    expect(validUntilForPreset("60", "2026-11-11")).toBe("2027-01-10");
    expect(validUntilForPreset("custom", "2026-11-11", "2027-02-01")).toBe(
      "2027-02-01",
    );
    expect(validUntilForPreset("custom", "2026-11-11")).toBeNull();
    expect(validUntilForPreset("custom", "2026-11-11", "")).toBeNull();
  });

  it("infers presets from stored valid_until dates", () => {
    expect(presetForValidUntil(null, "2026-11-11")).toBe("none");
    expect(presetForValidUntil(undefined, "2026-11-11")).toBe("none");
    expect(presetForValidUntil("2026-11-18", "2026-11-11")).toBe("7");
    expect(presetForValidUntil("2026-11-25", "2026-11-11")).toBe("14");
    expect(presetForValidUntil("2026-12-11", "2026-11-11")).toBe("30");
    expect(presetForValidUntil("2027-01-10", "2026-11-11")).toBe("60");
    expect(presetForValidUntil("2026-12-01", "2026-11-11")).toBe("custom");
  });
});

describe("formatting", () => {
  it("formats valid_until for display", () => {
    expect(formatValidUntil("2026-12-11")).toBe("Dec 11, 2026");
    expect(formatValidUntil(new Date(2026, 11, 11), "long")).toBe(
      "December 11, 2026",
    );
    expect(formatValidUntil(null)).toBe("No expiry");
  });

  it("words the quote validity email sentence", () => {
    expect(quoteValiditySentence("2026-12-11")).toBe(
      "This quote is valid until December 11, 2026.",
    );
    expect(quoteValiditySentence(undefined)).toBe(
      "This quote has no expiration date.",
    );
  });
});

describe("isQuoteExpired and displayQuoteStatus", () => {
  it("only expires sent quotes", () => {
    for (const status of [
      "draft",
      "accepted",
      "declined",
      "converted",
    ] as const) {
      expect(
        isQuoteExpired(
          { status, valid_until: "2020-01-01", expired: true },
          "2026-12-24",
        ),
      ).toBe(false);
      expect(
        displayQuoteStatus(
          { status, valid_until: "2020-01-01", expired: true },
          "2026-12-24",
        ),
      ).toBe(status);
    }
  });

  it("uses the precomputed DB expired flag when today is omitted", () => {
    expect(isQuoteExpired({ status: "sent", expired: true })).toBe(true);
    expect(isQuoteExpired({ status: "sent", expired: false })).toBe(false);
    expect(displayQuoteStatus({ status: "sent", expired: true })).toBe(
      "expired",
    );
    expect(displayQuoteStatus({ status: "sent", expired: false })).toBe("sent");
  });

  it("returns false for sent quotes with no valid_until date", () => {
    expect(isQuoteExpired({ status: "sent", valid_until: null })).toBe(false);
    expect(
      isQuoteExpired({ status: "sent", valid_until: undefined }, "2026-12-24"),
    ).toBe(false);
  });

  it("compares valid_until against explicit today (string or Date)", () => {
    expect(
      isQuoteExpired(
        { status: "sent", valid_until: "2026-12-23" },
        "2026-12-24",
      ),
    ).toBe(true);
    expect(
      isQuoteExpired(
        { status: "sent", valid_until: "2026-12-24" },
        "2026-12-24",
      ),
    ).toBe(false);
    expect(
      isQuoteExpired(
        { status: "sent", valid_until: "2026-12-25" },
        new Date(2026, 11, 24),
      ),
    ).toBe(false);
    expect(
      isQuoteExpired(
        { status: "sent", valid_until: "2026-12-23" },
        new Date(2026, 11, 24),
      ),
    ).toBe(true);
    expect(
      displayQuoteStatus(
        { status: "sent", valid_until: "2026-12-23" },
        "2026-12-24",
      ),
    ).toBe("expired");
    expect(
      isQuoteExpired({ status: "sent", valid_until: "2026-12-23" }, ""),
    ).toBe(false);
  });

  it("falls back to current UTC date when neither today nor expired flag is provided", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T12:00:00.000Z"));
    expect(isQuoteExpired({ status: "sent", valid_until: "2026-12-23" })).toBe(
      true,
    );
    expect(isQuoteExpired({ status: "sent", valid_until: "2026-12-24" })).toBe(
      false,
    );
    vi.useRealTimers();
  });
});
