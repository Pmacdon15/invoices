import { neon } from "@neondatabase/serverless";
import { cacheTag } from "next/cache";
import type { OrgSettings } from "@/dal/types";
import { DEFAULT_INVOICE_PREFIX } from "@/lib/invoice-number";
import { DEFAULT_QUOTE_PREFIX } from "@/lib/quote-number";

function withOrgSettingsDefaults(
  orgId: string,
  row?: Partial<OrgSettings>,
): OrgSettings {
  return {
    org_id: row?.org_id ?? orgId,
    invoice_prefix: row?.invoice_prefix ?? DEFAULT_INVOICE_PREFIX,
    last_invoice_number: row?.last_invoice_number ?? 0,
    quote_prefix: row?.quote_prefix ?? DEFAULT_QUOTE_PREFIX,
    last_quote_number: row?.last_quote_number ?? 0,
  };
}

/** An organization's settings; the defaults until it saves any. */
export async function getOrgSettingsDb(orgId: string): Promise<OrgSettings> {
  "use cache";
  cacheTag(`org-settings-${orgId}`);

  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const [row] = (await sql`
    SELECT org_id, invoice_prefix, last_invoice_number, quote_prefix, last_quote_number
    FROM org_settings
    WHERE org_id = ${orgId}
  `) as OrgSettings[];

  return withOrgSettingsDefaults(orgId, row);
}

/**
 * Sets the prefix new invoices are numbered with. Invoices already made keep
 * the prefix they were numbered with.
 */
export async function updateInvoicePrefixDb(
  orgId: string,
  prefix: string,
): Promise<OrgSettings> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const [row] = (await sql`
    INSERT INTO org_settings (org_id, invoice_prefix)
    VALUES (${orgId}, ${prefix})
    ON CONFLICT (org_id) DO UPDATE SET invoice_prefix = EXCLUDED.invoice_prefix
    RETURNING org_id, invoice_prefix, last_invoice_number, quote_prefix, last_quote_number
  `) as OrgSettings[];
  return withOrgSettingsDefaults(orgId, row);
}

/**
 * Sets the prefix new quotes are numbered with. Quotes already made keep
 * the prefix they were numbered with.
 */
export async function updateQuotePrefixDb(
  orgId: string,
  prefix: string,
): Promise<OrgSettings> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Config Error");
  }
  const sql = neon(process.env.DATABASE_URL);
  const [row] = (await sql`
    INSERT INTO org_settings (org_id, quote_prefix)
    VALUES (${orgId}, ${prefix})
    ON CONFLICT (org_id) DO UPDATE SET quote_prefix = EXCLUDED.quote_prefix
    RETURNING org_id, invoice_prefix, last_invoice_number, quote_prefix, last_quote_number
  `) as OrgSettings[];
  return withOrgSettingsDefaults(orgId, row);
}
