import { clerkClient } from "@clerk/nextjs/server";
import { errAsync, okAsync } from "neverthrow";
import z from "zod";
import { isOverMemberShipLimit } from "@/db/clerk";
import { getMonthlyInvoiceCount } from "@/db/invoices";
import {
  convertQuoteToInvoiceDb,
  createQuoteDb,
  deleteQuoteDb,
  fetchingQuoteByIdDb,
  fetchingQuotesDb,
  getQuotePdfDb,
  loadQuoteByIdDb,
  searchQuotesDb,
  sendQuoteDb,
  updateQuoteDb,
  updateQuoteStatusDb,
} from "@/db/quotes";
import { type AuthContext, resolveAuth } from "@/lib/auth-context";
import {
  ConvertQuoteSchema,
  CreateQuoteSchema,
  IdSchema,
  UpdateQuoteSchema,
  UpdateQuoteStatusSchema,
} from "./schema";
import type {
  CreateQuoteInput,
  FullQuote,
  PaginatedValue,
  Quote,
  QuoteStatus,
  Result,
  UpdateQuoteInput,
} from "./types";

export async function getQuotes(
  page: number,
  query?: string,
  ctx?: AuthContext,
  status?: QuoteStatus,
): Promise<Result<PaginatedValue<Quote>>> {
  const { orgId } = await resolveAuth(ctx);
  if (!orgId) {
    return { data: null, error: "No org" };
  }

  try {
    const data = await fetchingQuotesDb(orgId, page, query, status);
    return { data, error: null };
  } catch (e: unknown) {
    console.error("Database Fetch Error:", e);
    return { data: null, error: "Database error occurred." };
  }
}

export async function getQuoteById(
  id: string,
  ctx?: AuthContext,
  /** Skip the cache, to read a change made earlier in the same request. */
  fresh = false,
): Promise<Result<FullQuote>> {
  const { orgId } = await resolveAuth(ctx);
  if (!orgId) {
    return { data: null, error: "No org" };
  }
  try {
    const data = fresh
      ? await loadQuoteByIdDb(id, orgId)
      : await fetchingQuoteByIdDb(id, orgId);
    if (!data) return { data: null, error: "Quote not found" };
    return { data, error: null };
  } catch (e: unknown) {
    console.error("Database Fetch Error:", e);
    return { data: null, error: "Failed to fetch quote." };
  }
}

export async function createQuoteDal(
  input: CreateQuoteInput,
  ctx?: AuthContext,
) {
  const { orgId } = await resolveAuth(ctx);

  if (!orgId) {
    return errAsync({ reason: "Not authorized" } as const);
  }

  const validation = CreateQuoteSchema.safeParse(input);
  if (!validation.success) {
    return errAsync({
      reason: "Validation failed",
      errors: z.treeifyError(validation.error),
    } as const);
  }

  try {
    const quote = await createQuoteDb(validation.data, orgId);
    return okAsync(quote);
  } catch (e: unknown) {
    console.error("Database Insert Error:", e);
    const message = e instanceof Error ? e.message : "";
    if (message === "Customer not found or is disabled") {
      return errAsync({ reason: "Customer not found or is disabled" } as const);
    }
    if (message === "One or more products are not found or are disabled") {
      return errAsync({
        reason: "One or more products are not found or are disabled",
      } as const);
    }
    return errAsync({ reason: "Db failed to create quote" } as const);
  }
}

export async function updateQuoteDal(
  input: UpdateQuoteInput,
  ctx?: AuthContext,
) {
  const { orgId } = await resolveAuth(ctx);

  if (!orgId) {
    return errAsync({ reason: "Not authorized" } as const);
  }

  const validation = UpdateQuoteSchema.safeParse(input);
  if (!validation.success) {
    return errAsync({
      reason: "Validation failed",
      errors: z.treeifyError(validation.error),
    } as const);
  }

  try {
    const quote = await updateQuoteDb(validation.data, orgId);
    return okAsync(quote);
  } catch (e: unknown) {
    console.error("Database Update Error:", e);
    const message = e instanceof Error ? e.message : "";
    if (message === "Converted quotes cannot be edited") {
      return errAsync({ reason: "Converted quotes cannot be edited" } as const);
    }
    if (message === "Customer not found or is disabled") {
      return errAsync({ reason: "Customer not found or is disabled" } as const);
    }
    if (message === "One or more products are not found or are disabled") {
      return errAsync({
        reason: "One or more products are not found or are disabled",
      } as const);
    }
    return errAsync({ reason: "Db failed to update quote" } as const);
  }
}

export async function updateQuoteStatusDal(
  id: string,
  status: QuoteStatus,
  ctx?: AuthContext,
) {
  const { orgId } = await resolveAuth(ctx);

  if (!orgId) {
    return errAsync({ reason: "Not authorized" } as const);
  }

  const validation = UpdateQuoteStatusSchema.safeParse({ id, status });
  if (!validation.success) {
    return errAsync({
      reason: "Validation failed",
      errors: z.treeifyError(validation.error),
    } as const);
  }

  try {
    const quote = await updateQuoteStatusDb(id, status, orgId);
    return okAsync(quote);
  } catch (e: unknown) {
    console.error("Database Update Error:", e);
    return errAsync({ reason: "Db failed to update quote" } as const);
  }
}

export async function deleteQuoteDal(id: string, ctx?: AuthContext) {
  const { orgId } = await resolveAuth(ctx);
  if (!orgId) {
    return errAsync({ reason: "Not authorized" } as const);
  }

  const validation = IdSchema.safeParse({ id });
  if (!validation.success) {
    return errAsync({
      reason: "Validation failed",
      errors: z.treeifyError(validation.error),
    } as const);
  }

  try {
    const data = await deleteQuoteDb(id, orgId);
    return okAsync(data);
  } catch (e: unknown) {
    console.error("Database Delete Error:", e);
    return errAsync({ reason: "Db failed to delete quote" } as const);
  }
}

async function orgSenderDetails(orgId: string) {
  const client = await clerkClient();

  const [org, memberships] = await Promise.all([
    client.organizations.getOrganization({ organizationId: orgId }),
    client.organizations.getOrganizationMembershipList({
      organizationId: orgId,
    }),
  ]);

  const adminMembership = memberships.data.find((m) => m.role === "org:admin");

  let adminEmail: string | undefined;
  if (adminMembership?.publicUserData?.userId) {
    const user = await client.users.getUser(
      adminMembership.publicUserData.userId,
    );
    adminEmail = user.emailAddresses[0]?.emailAddress;
  }

  return {
    orgName: org.name,
    orgImageUrl: org.imageUrl,
    adminEmail,
  };
}

export async function getQuotePdfDal(id: string, ctx?: AuthContext) {
  const { orgId } = await resolveAuth(ctx);
  if (!orgId) {
    return errAsync({ reason: "Not authorized" } as const);
  }

  const validation = IdSchema.safeParse({ id });
  if (!validation.success) {
    return errAsync({
      reason: "Validation failed",
      errors: z.treeifyError(validation.error),
    } as const);
  }

  try {
    const client = await clerkClient();
    const org = await client.organizations.getOrganization({
      organizationId: orgId,
    });
    const found = await getQuotePdfDb(
      id,
      orgId,
      org.name,
      org.hasImage ? org.imageUrl : undefined,
    );
    if (!found) {
      return errAsync({ reason: "Quote not found" } as const);
    }
    return okAsync(found);
  } catch (e: unknown) {
    console.error("Quote PDF Error:", e);
    return errAsync({ reason: "Failed to build quote PDF" } as const);
  }
}

export async function sendQuoteDal(id: string, ctx?: AuthContext) {
  const { orgId, has } = await resolveAuth(ctx);

  const hasSendEmail = has({ feature: "send_email" });
  if (!orgId || !hasSendEmail) {
    return errAsync({ reason: "Not authorized" } as const);
  }

  const validation = IdSchema.safeParse({ id });
  if (!validation.success) {
    return errAsync({
      reason: "Validation failed",
      errors: z.treeifyError(validation.error),
    } as const);
  }

  let orgName: string;
  let orgImageUrl: string | undefined;
  let adminEmail: string | undefined;

  try {
    ({ orgName, orgImageUrl, adminEmail } = await orgSenderDetails(orgId));
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Unknown error";
    console.error("Send Quote Error (Clerk lookup):", e);
    return errAsync({ reason: "Failed to send quote", message } as const);
  }

  try {
    const quote = await sendQuoteDb(
      id,
      orgId,
      orgName,
      orgImageUrl,
      adminEmail,
    );
    return okAsync(quote);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Unknown error";
    console.error("Send Quote Error:", e);
    return errAsync({ reason: "Failed to send quote", message } as const);
  }
}

export async function searchQuotesDal(
  query: string,
  ctx?: AuthContext,
): Promise<Result<Quote[]>> {
  const { orgId } = await resolveAuth(ctx);
  if (!orgId) {
    return { data: null, error: "No org" };
  }
  try {
    const data = await searchQuotesDb(orgId, query);
    return { data, error: null };
  } catch (e: unknown) {
    console.error("Database Search Error:", e);
    return { data: null, error: "Database error occurred." };
  }
}

export async function convertQuoteToInvoiceDal(
  id: string,
  dueDate?: string | null,
  ctx?: AuthContext,
) {
  const { orgId, has } = await resolveAuth(ctx);

  if (!orgId) {
    return errAsync({ reason: "Not authorized" } as const);
  }

  const PRO_SLUG =
    process.env.NEXT_PUBLIC_CLERK_PRO_INVOICES_SLUG ||
    "create_up_to_100_invoices_a_month";
  const BASIC_SLUG =
    process.env.NEXT_PUBLIC_CLERK_BASIC_INVOICES_SLUG ||
    "create_up_to_10_invoices_a_month";
  const FREE_SLUG =
    process.env.NEXT_PUBLIC_CLERK_FREE_INVOICES_SLUG ||
    "create_up_to_5_invoices_a_month";

  const PRO_LIMIT = parseInt(process.env.NEXT_PUBLIC_PRO_LIMIT || "100", 10);
  const BASIC_LIMIT = parseInt(
    process.env.NEXT_PUBLIC_BASIC_INVOICE_LIMIT || "10",
    10,
  );
  const FREE_LIMIT = parseInt(
    process.env.NEXT_PUBLIC_FREE_INVOICE_LIMIT || "5",
    10,
  );

  let limit = 0;
  if (has({ feature: PRO_SLUG })) {
    limit = PRO_LIMIT;
  } else if (has({ feature: BASIC_SLUG })) {
    limit = BASIC_LIMIT;
  } else if (has({ feature: FREE_SLUG })) {
    limit = FREE_LIMIT;
  }

  try {
    const [isOverMemberShipLimitValue, currentCount] = await Promise.all([
      isOverMemberShipLimit(orgId),
      getMonthlyInvoiceCount(orgId),
    ]);

    if (isOverMemberShipLimitValue) {
      return errAsync({
        reason: "Over organization membership limit",
      } as const);
    }

    if (currentCount >= limit) {
      return errAsync({
        reason: `Usage limit reached, limit: ${limit} a month with your plan. Consider upgrading.`,
      } as const);
    }
  } catch (e) {
    console.error("Error failed to verify limits: ", e);
    return errAsync({ reason: "Failed to verify limits" } as const);
  }

  const validation = ConvertQuoteSchema.safeParse({ id, due_date: dueDate });
  if (!validation.success) {
    return errAsync({
      reason: "Validation failed",
      errors: z.treeifyError(validation.error),
    } as const);
  }

  try {
    const result = await convertQuoteToInvoiceDb(
      validation.data.id,
      orgId,
      validation.data.due_date,
    );
    return okAsync(result);
  } catch (e: unknown) {
    console.error("Database Convert Error:", e);
    const message = e instanceof Error ? e.message : "";
    if (message === "Quote not found or not authorized") {
      return errAsync({ reason: "Quote not found or not authorized" } as const);
    }
    if (message === "Quote has already been converted to an invoice") {
      return errAsync({
        reason: "Quote has already been converted to an invoice",
      } as const);
    }
    if (message === "Customer not found or is disabled") {
      return errAsync({ reason: "Customer not found or is disabled" } as const);
    }
    if (message === "One or more products are not found or are disabled") {
      return errAsync({
        reason: "One or more products are not found or are disabled",
      } as const);
    }
    return errAsync({ reason: "Db failed to convert quote" } as const);
  }
}
