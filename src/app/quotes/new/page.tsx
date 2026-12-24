import { Suspense } from "react";
import NewInvoiceFallback from "@/components/fallbacks/new-invoice-fallback";
import { QuoteForm } from "@/components/forms/quote-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getCustomers } from "@/dal/customers";
import { getProducts } from "@/dal/products";

export default function NewQuotePage() {
  const customersPromise = getCustomers(1, true);
  const productsPromise = getProducts(1, true);

  return (
    <div className="flex md:mt-16 mt-4 w-full px-4">
      <Card className="w-full max-w-4xl mx-auto shadow-lg border-muted/50">
        <CardHeader>
          <CardTitle className="text-2xl font-bold">
            <h1>Create New Quote</h1>
          </CardTitle>
          <CardDescription>
            Generate a new quote by selecting a customer and adding products.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<NewInvoiceFallback isModal />}>
            <QuoteForm
              isModal
              customersPromise={customersPromise}
              productsPromise={productsPromise}
            />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}
