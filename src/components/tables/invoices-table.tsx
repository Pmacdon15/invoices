"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo } from "react";
import { Button } from "@/components/ui/button";
import type { Invoice } from "@/dal/types";
import { DataTable } from "./data-table";
import { getInvoicesColumns } from "./invoice-columns";

interface InvoicesTableProps {
  data: Invoice[];
  totalPages: number;
  currentPage: number;
  totalCount: number;
  statusFilter?: string;
  onClearFilter?: () => void;
  emptyAction?: ReactNode;
  setOptimistic: (action: { type: "delete"; payload: string }) => void;
}

export function InvoicesTable({
  data,
  totalPages,
  currentPage,
  totalCount,
  statusFilter,
  onClearFilter,
  emptyAction,
  setOptimistic,
}: InvoicesTableProps) {
  const columns = useMemo(
    () => getInvoicesColumns({ setOptimistic }),
    [setOptimistic],
  );

  if (!data || data.length < 1) {
    const isFiltered = Boolean(statusFilter && statusFilter !== "all");
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-10 text-center border-2 border-dashed rounded-xl bg-muted/20">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <FileText className="h-6 w-6" aria-hidden="true" />
        </div>
        {isFiltered ? (
          <>
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                No {statusFilter} invoices found
              </p>
              <p className="text-sm text-muted-foreground max-w-sm">
                Clear the status filter to see all of your invoices.
              </p>
            </div>
            {onClearFilter && (
              <Button type="button" variant="outline" onClick={onClearFilter}>
                Clear filter
              </Button>
            )}
          </>
        ) : (
          <>
            <div className="space-y-1">
              <p className="font-semibold text-foreground">No invoices yet</p>
              <p className="text-sm text-muted-foreground max-w-sm">
                Create your first invoice to start billing your customers.
              </p>
            </div>
            {emptyAction ?? (
              <Button asChild>
                <Link href="/invoices/new">Create Invoice</Link>
              </Button>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={data}
        totalPages={totalPages}
        currentPage={currentPage}
      />

      <div className="flex items-center justify-between text-sm text-muted-foreground px-2">
        <span>Total Invoices: {totalCount}</span>
        <span>
          Page {currentPage} of {totalPages}
        </span>
      </div>
    </div>
  );
}
