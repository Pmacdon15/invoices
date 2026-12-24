"use client";

import { PlusCircle } from "lucide-react";
import { Suspense, useState } from "react";
import NewInvoiceFallback from "@/components/fallbacks/new-invoice-fallback";
import { QuoteForm } from "@/components/forms/quote-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type {
  Customer,
  PaginatedValue,
  Product,
  Quote,
  Result,
} from "@/dal/types";

interface CreateQuoteDialogProps {
  customersPromise: Promise<Result<PaginatedValue<Customer>>>;
  productsPromise: Promise<Result<PaginatedValue<Product>>>;
  onOptimistic: (newQuote: Quote) => void;
}

export function CreateQuoteDialog({
  customersPromise,
  productsPromise,
  onOptimistic,
}: CreateQuoteDialogProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button className="flex items-center gap-2">
          <PlusCircle className="h-4 w-4" /> Create Quote
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>Create New Quote</DialogTitle>
          <DialogDescription>
            Generate a new quote by selecting a customer and adding products.
          </DialogDescription>
        </DialogHeader>
        <Suspense fallback={<NewInvoiceFallback isModal />}>
          <QuoteForm
            isModal
            customersPromise={customersPromise}
            productsPromise={productsPromise}
            onOptimistic={(newQuote) => {
              onOptimistic(newQuote);
              setIsOpen(false);
            }}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
