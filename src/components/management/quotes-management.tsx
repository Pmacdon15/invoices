"use client";

import { use, useOptimistic, useState } from "react";
import { CreateQuoteDialog } from "@/components/create-quote-dialog";
import { QuotesTable } from "@/components/tables/quotes-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  Customer,
  PaginatedValue,
  Product,
  Quote,
  Result,
} from "@/dal/types";
import { isQuoteExpired } from "@/lib/quote-expiry";

interface QuotesManagementProps {
  quotesPromise: Promise<Result<PaginatedValue<Quote>>>;
  customersPromise: Promise<Result<PaginatedValue<Customer>>>;
  productsPromise: Promise<Result<PaginatedValue<Product>>>;
}

type OptimisticAction =
  | { type: "add"; payload: Quote }
  | { type: "delete"; payload: string };

export function QuotesManagement({
  quotesPromise,
  customersPromise,
  productsPromise,
}: QuotesManagementProps) {
  const { data, error } = use(quotesPromise);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [optimisticState, setOptimistic] = useOptimistic(
    data,
    (state, action: OptimisticAction) => {
      // State is only null when loading failed, and then nothing can dispatch.
      /* v8 ignore next -- @preserve */
      if (!state) return state;

      if (action.type === "add") {
        return {
          ...state,
          data: [action.payload, ...state.data],
          totalCount: state.totalCount + 1,
        };
      }

      if (action.type === "delete") {
        return {
          ...state,
          data: state.data.filter((q) => q.id !== action.payload),
          totalCount: state.totalCount - 1,
        };
      }

      return state;
    },
  );

  if (error !== null) {
    return <div className="text-destructive">Error: {error}</div>;
  }

  // optimisticState is never null past the error check above.
  /* v8 ignore next -- @preserve */
  const filteredQuotes =
    optimisticState?.data.filter((quote) => {
      if (statusFilter === "all") return true;
      // Expired quotes are still sent, so they show under "Sent" too.
      if (statusFilter === "expired") return isQuoteExpired(quote);
      return quote.status === statusFilter;
    }) ?? [];

  const createDialog = (
    <CreateQuoteDialog
      customersPromise={customersPromise}
      productsPromise={productsPromise}
      onOptimistic={(newQuote) => {
        setOptimistic({ type: "add", payload: newQuote });
      }}
    />
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-end">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground">
            Managing your quotes and estimates.
          </p>
          <div className="flex items-center gap-2">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                className="w-[150px]"
                aria-label="Filter by status"
              >
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="sent">Sent</SelectItem>
                <SelectItem value="accepted">Accepted</SelectItem>
                <SelectItem value="declined">Declined</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="converted">Converted</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {createDialog}
      </div>

      <QuotesTable
        data={filteredQuotes}
        totalPages={data?.totalPages ?? 1}
        currentPage={data?.currentPage ?? 1}
        totalCount={optimisticState?.totalCount ?? 0}
        statusFilter={statusFilter}
        onClearFilter={() => setStatusFilter("all")}
        emptyAction={createDialog}
        setOptimistic={setOptimistic}
      />
    </div>
  );
}
