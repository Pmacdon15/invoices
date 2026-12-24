"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Eye } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Quote } from "@/dal/types";
import {
  type DisplayQuoteStatus,
  displayQuoteStatus,
  formatValidUntil,
} from "@/lib/quote-expiry";
import { quoteLabel } from "@/lib/quote-number";
import { cn } from "@/lib/utils";
import { ConvertQuoteButton } from "../buttons/convert-quote-button";
import DeleteQuoteButton from "../buttons/delete-quote-button";

const STATUS_VARIANTS: Record<
  DisplayQuoteStatus,
  "default" | "secondary" | "destructive"
> = {
  draft: "secondary",
  sent: "secondary",
  accepted: "default",
  declined: "destructive",
  converted: "default",
  expired: "destructive",
};

/** The quote's status, shown as "Expired" once a sent quote is past valid_until. */
export function QuoteStatusBadge({
  quote,
}: {
  quote: Pick<Quote, "status" | "valid_until" | "expired">;
}) {
  const status = displayQuoteStatus(quote);
  return (
    <Badge variant={STATUS_VARIANTS[status]} className="capitalize">
      {status}
    </Badge>
  );
}

interface GetColumnProps {
  setOptimistic: (action: { type: "delete"; payload: string }) => void;
}

export const getQuotesColumns = ({
  setOptimistic,
}: GetColumnProps): ColumnDef<Quote>[] => [
  {
    accessorKey: "id",
    header: "Quote #",
    cell: ({ row }) => {
      const id = row.original.id;
      const isOptimistic = id.startsWith("opt-");
      return (
        <div className="flex items-center gap-2">
          <Link
            href={(isOptimistic ? "#" : `/quotes/${id}`) as Route}
            className={cn(
              "font-mono text-xs text-primary hover:underline",
              isOptimistic && "opacity-50 pointer-events-none",
            )}
          >
            {quoteLabel(row.original)}
          </Link>
          {isOptimistic && (
            <Badge variant="outline" className="text-[10px] h-4 px-1">
              Saving...
            </Badge>
          )}
        </div>
      );
    },
  },
  {
    accessorKey: "customer",
    header: "Customer",
    cell: ({ row }) => {
      const customer = row.original.customer;
      return (
        <div className="flex flex-col">
          <span className="font-medium text-sm">
            {customer ? customer.name : "Unknown"}
          </span>
          <span className="text-xs text-muted-foreground">
            {customer?.email}
          </span>
        </div>
      );
    },
  },
  {
    accessorKey: "created_at",
    header: "Date",
    cell: ({ row }) => {
      const date = row.original.created_at;
      return date ? new Date(date).toLocaleDateString() : "Pending";
    },
  },
  {
    accessorKey: "valid_until",
    header: "Valid Until",
    cell: ({ row }) => formatValidUntil(row.original.valid_until),
  },
  {
    accessorKey: "total",
    header: "Total",
    cell: ({ row }) => {
      const amount = Number(row.original.total);
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(amount);
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <QuoteStatusBadge quote={row.original} />,
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const isOptimistic = row.original.id.startsWith("opt-");
      const isConverted = row.original.status === "converted";
      return (
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" disabled={isOptimistic}>
            <Link
              href={`/quotes/${row.original.id}` as Route}
              aria-label="View quote"
            >
              <Eye className="h-4 w-4" />
            </Link>
          </Button>
          {isConverted && row.original.converted_invoice_id ? (
            <Link
              href={`/invoices/${row.original.converted_invoice_id}` as Route}
            >
              <Badge
                variant="outline"
                className="hover:bg-accent cursor-pointer whitespace-nowrap"
              >
                View Invoice
              </Badge>
            </Link>
          ) : (
            !isConverted && (
              <ConvertQuoteButton
                quoteId={row.original.id}
                quoteLabel={quoteLabel(row.original)}
                disabled={isOptimistic}
                compact
              />
            )
          )}
          <DeleteQuoteButton
            rowId={row.original.id}
            setOptimisticQuotes={(id) =>
              setOptimistic({ type: "delete", payload: id })
            }
          />
        </div>
      );
    },
  },
];
