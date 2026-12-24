import { ChevronLeft, FileText } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { QuoteDetails } from "@/components/quote-details";
import { Button } from "@/components/ui/button";
import { getCustomers } from "@/dal/customers";
import { getProducts } from "@/dal/products";
import { getQuoteById } from "@/dal/quotes";

export default function QuotePage(props: PageProps<"/quotes/[id]">) {
  const quotePromise = props.params.then((p) => getQuoteById(p.id));
  const customersPromise = getCustomers(1, true);
  const productsPromise = getProducts(1, true);

  return (
    <div className="container mx-auto py-10 px-4 max-w-4xl">
      <div className="mb-6">
        <Button
          asChild
          variant="ghost"
          className="-ml-4 text-muted-foreground hover:text-foreground"
        >
          <Link href="/quotes" className="flex items-center gap-2">
            <ChevronLeft className="h-4 w-4" /> Back to Quotes
          </Link>
        </Button>
      </div>

      <Suspense
        fallback={
          <div className="flex items-center justify-center p-20">
            <FileText className="h-10 w-10 animate-pulse text-muted" />
          </div>
        }
      >
        <QuoteDetails
          quotePromise={quotePromise}
          customersPromise={customersPromise}
          productsPromise={productsPromise}
        />
      </Suspense>
    </div>
  );
}
