"use server";

import { updateTag } from "next/cache";
import {
  convertQuoteToInvoiceDal,
  createQuoteDal,
  deleteQuoteDal,
  sendQuoteDal,
  updateQuoteDal,
  updateQuoteStatusDal,
} from "@/dal/quotes";
import type {
  CreateQuoteInput,
  QuoteStatus,
  UpdateQuoteInput,
} from "@/dal/types";
import { handleMutationError } from "./utils";

export async function createQuoteAction(input: CreateQuoteInput) {
  const result = await createQuoteDal(input);

  return result.match(
    (data) => {
      updateTag(`quotes-${data.org_id}`);
      return { data };
    },
    (err) => {
      return handleMutationError(err);
    },
  );
}

export async function updateQuoteAction(input: UpdateQuoteInput) {
  const result = await updateQuoteDal(input);

  return result.match(
    (data) => {
      updateTag(`quotes-${data.org_id}`);
      updateTag(`quote-${data.id}`);
      return { data };
    },
    (err) => {
      return handleMutationError(err);
    },
  );
}

export async function updateQuoteStatusAction(id: string, status: QuoteStatus) {
  const result = await updateQuoteStatusDal(id, status);

  return result.match(
    (data) => {
      updateTag(`quotes-${data.org_id}`);
      updateTag(`quote-${data.id}`);
      return { data };
    },
    (err) => {
      return handleMutationError(err);
    },
  );
}

export async function deleteQuoteAction(id: string) {
  const result = await deleteQuoteDal(id);

  return result.match(
    (data) => {
      updateTag(`quotes-${data.org_id}`);
      updateTag(`quote-${data.id}`);
      return { data };
    },
    (err) => {
      return handleMutationError(err);
    },
  );
}

export async function sendQuoteAction(quoteId: string) {
  const result = await sendQuoteDal(quoteId);

  return result.match(
    (data) => {
      updateTag(`quotes-${data.org_id}`);
      updateTag(`quote-${data.id}`);
      return { data };
    },
    (err) => {
      return handleMutationError(err);
    },
  );
}

export async function convertQuoteToInvoiceAction(
  id: string,
  dueDate?: string | null,
) {
  const result = await convertQuoteToInvoiceDal(id, dueDate);

  return result.match(
    (data) => {
      updateTag(`quotes-${data.quote.org_id}`);
      updateTag(`quote-${data.quote.id}`);
      updateTag(`invoices-${data.invoice.org_id}`);
      updateTag(`stats-${data.invoice.org_id}`);
      return { data };
    },
    (err) => {
      return handleMutationError(err);
    },
  );
}
