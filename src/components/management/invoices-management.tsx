"use client";

import { use, useOptimistic, useState } from "react";
import { CreateInvoiceDialog } from "@/components/create-invoice-dialog";
import { InvoicesTable } from "@/components/tables/invoices-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  Customer,
  Invoice,
  PaginatedValue,
  Product,
  Result,
} from "@/dal/types";
import { isOverdue } from "@/lib/overdue";

interface InvoicesManagementProps {
  invoicesPromise: Promise<Result<PaginatedValue<Invoice>>>;
  customersPromise: Promise<Result<PaginatedValue<Customer>>>;
  productsPromise: Promise<Result<PaginatedValue<Product>>>;
}

type OptimisticAction =
  | { type: "add"; payload: Invoice }
  | { type: "delete"; payload: string };

export function InvoicesManagement({
  invoicesPromise,
  customersPromise,
  productsPromise,
}: InvoicesManagementProps) {
  const { data, error } = use(invoicesPromise);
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
          data: state.data.filter((i) => i.id !== action.payload),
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
  const filteredInvoices =
    optimisticState?.data.filter((invoice) => {
      if (statusFilter === "all") return true;
      // Overdue invoices are still sent, so they show under "Sent" too.
      if (statusFilter === "overdue") return isOverdue(invoice);
      return invoice.status === statusFilter;
    }) ?? [];

  const createDialog = (
    <CreateInvoiceDialog
      customersPromise={customersPromise}
      productsPromise={productsPromise}
      onOptimistic={(newInvoice) => {
        setOptimistic({ type: "add", payload: newInvoice });
      }}
    />
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-end">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground">
            Managing your billing and payments.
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
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {createDialog}
      </div>

      <InvoicesTable
        data={filteredInvoices}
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
