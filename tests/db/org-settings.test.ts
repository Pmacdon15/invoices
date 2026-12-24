import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSqlMock } from "./sql-mock";

const mocks = vi.hoisted(() => ({ neon: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@neondatabase/serverless", () => ({ neon: mocks.neon }));
vi.mock("next/cache", () => ({ cacheTag: mocks.cacheTag }));

import {
  getOrgSettingsDb,
  updateInvoicePrefixDb,
  updateQuotePrefixDb,
} from "@/db/org-settings";

const sql = createSqlMock();
const ORG = "org_1";

beforeEach(() => {
  sql.reset();
  mocks.neon.mockReturnValue(sql.sql);
  vi.stubEnv("DATABASE_URL", "postgres://test");
});

describe("getOrgSettingsDb", () => {
  it("throws without DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(getOrgSettingsDb(ORG)).rejects.toThrow("Config Error");
  });

  it("returns the org's saved settings, cached under its tag", async () => {
    const saved = {
      org_id: ORG,
      invoice_prefix: "ACME",
      last_invoice_number: 41,
      quote_prefix: "EST",
      last_quote_number: 9,
    };
    sql.respond(() => [saved]);
    await expect(getOrgSettingsDb(ORG)).resolves.toEqual(saved);
    expect(mocks.cacheTag).toHaveBeenCalledWith(`org-settings-${ORG}`);
    expect(sql.queries()[0].text).toContain("FROM org_settings");
    expect(sql.queries()[0].values).toEqual([ORG]);
  });

  it("fills in quote defaults when a partial row lacks quote columns", async () => {
    sql.respond(() => [
      {
        org_id: ORG,
        invoice_prefix: "ACME",
        last_invoice_number: 41,
      },
    ]);
    await expect(getOrgSettingsDb(ORG)).resolves.toEqual({
      org_id: ORG,
      invoice_prefix: "ACME",
      last_invoice_number: 41,
      quote_prefix: "QUO",
      last_quote_number: 0,
    });
  });

  it("returns the defaults for an org that hasn't saved any", async () => {
    await expect(getOrgSettingsDb(ORG)).resolves.toEqual({
      org_id: ORG,
      invoice_prefix: "INV",
      last_invoice_number: 0,
      quote_prefix: "QUO",
      last_quote_number: 0,
    });
  });
});

describe("updateInvoicePrefixDb", () => {
  it("throws without DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(updateInvoicePrefixDb(ORG, "ACME")).rejects.toThrow(
      "Config Error",
    );
  });

  it("upserts the prefix and returns the settings", async () => {
    const saved = {
      org_id: ORG,
      invoice_prefix: "ACME",
      last_invoice_number: 3,
      quote_prefix: "QUO",
      last_quote_number: 0,
    };
    sql.respond(() => [saved]);
    await expect(updateInvoicePrefixDb(ORG, "ACME")).resolves.toEqual(saved);
    const [query] = sql.queries();
    expect(query.text).toContain("INSERT INTO org_settings");
    expect(query.text).toContain(
      "ON CONFLICT (org_id) DO UPDATE SET invoice_prefix = EXCLUDED.invoice_prefix",
    );
    expect(query.values).toEqual([ORG, "ACME"]);
  });
});

describe("updateQuotePrefixDb", () => {
  it("throws without DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(updateQuotePrefixDb(ORG, "EST")).rejects.toThrow(
      "Config Error",
    );
  });

  it("upserts the quote prefix and returns the settings", async () => {
    const saved = {
      org_id: ORG,
      invoice_prefix: "INV",
      last_invoice_number: 0,
      quote_prefix: "EST",
      last_quote_number: 5,
    };
    sql.respond(() => [saved]);
    await expect(updateQuotePrefixDb(ORG, "EST")).resolves.toEqual(saved);
    const [query] = sql.queries();
    expect(query.text).toContain("INSERT INTO org_settings");
    expect(query.text).toContain(
      "ON CONFLICT (org_id) DO UPDATE SET quote_prefix = EXCLUDED.quote_prefix",
    );
    expect(query.values).toEqual([ORG, "EST"]);
  });
});
