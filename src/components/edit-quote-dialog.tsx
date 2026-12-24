"use client";

import { useState } from "react";
import type {
  Customer,
  FullQuote,
  PaginatedValue,
  Product,
  Result,
} from "@/dal/types";
import { QuoteForm } from "./forms/quote-form";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";

interface EditQuoteDialogProps {
  quote: FullQuote;
  customersPromise: Promise<Result<PaginatedValue<Customer>>>;
  productsPromise: Promise<Result<PaginatedValue<Product>>>;
}

export function EditQuoteDialog({
  quote,
  customersPromise,
  productsPromise,
}: EditQuoteDialogProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (quote.status === "converted") {
    return null;
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Edit</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>Edit Quote</DialogTitle>
          <DialogDescription>Update the quote details below.</DialogDescription>
        </DialogHeader>
        <QuoteForm
          isModal
          initialData={quote}
          customersPromise={customersPromise}
          productsPromise={productsPromise}
          onOptimistic={() => setIsOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
