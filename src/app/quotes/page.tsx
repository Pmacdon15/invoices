import { Suspense } from "react";
import QuotesFallback from "@/components/fallbacks/quotes-fallback";
import { QuotesManagement } from "@/components/management/quotes-management";
import { SearchSelector } from "@/components/ui/search-selector";
import { getCustomers } from "@/dal/customers";
import { getProducts } from "@/dal/products";
import { getQuotes } from "@/dal/quotes";

export default function QuotesPage(props: PageProps<"/quotes">) {
  const quotesPromise = props.searchParams.then((params) => {
    const page =
      Number(Array.isArray(params.page) ? params.page[0] : params.page) || 1;
    const query = Array.isArray(params.query) ? params.query[0] : params.query;
    return getQuotes(page, query);
  });

  const customersPromise = getCustomers(1, true);
  const productsPromise = getProducts(1, true);

  return (
    <div className="container mx-auto py-10 px-4 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
        <h1 className="text-3xl font-bold">Quotes</h1>
        <Suspense>
          <SearchSelector
            placeholder="Search quotes..."
            apiEndpoint="/api/quotes/search"
          />
        </Suspense>
      </div>
      <Suspense fallback={<QuotesFallback />}>
        <QuotesManagement
          quotesPromise={quotesPromise}
          customersPromise={customersPromise}
          productsPromise={productsPromise}
        />
      </Suspense>
    </div>
  );
}
