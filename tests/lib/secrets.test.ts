import { describe, expect, it } from "vitest";
import { secretMatches } from "@/lib/secrets";

describe("secretMatches", () => {
  it("accepts the exact secret", () => {
    expect(secretMatches("Bearer s3cret", "Bearer s3cret")).toBe(true);
  });

  it("refuses a different value, whatever its length", () => {
    expect(secretMatches("Bearer s3cres", "Bearer s3cret")).toBe(false);
    expect(secretMatches("Bearer", "Bearer s3cret")).toBe(false);
    expect(secretMatches("Bearer s3cret2", "Bearer s3cret")).toBe(false);
  });

  it("refuses a missing value", () => {
    expect(secretMatches(null, "s3cret")).toBe(false);
    expect(secretMatches(undefined, "s3cret")).toBe(false);
    expect(secretMatches("", "s3cret")).toBe(false);
  });

  it("never matches when no secret is configured", () => {
    expect(secretMatches("", "")).toBe(false);
    expect(secretMatches("anything", undefined)).toBe(false);
  });
});
