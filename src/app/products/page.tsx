import { Suspense } from "react";
import ProductsFallback from "@/components/fallbacks/products-fallback";
import { ProductsManagement } from "@/components/management/products-management";
import { SearchSelector } from "@/components/ui/search-selector";
import { getProducts } from "@/dal/products";

export default function ProductsPage(props: PageProps<"/products">) {
  const dataPromise = props.searchParams.then((searchParams) => {
    const page =
      Number(
        Array.isArray(searchParams.page)
          ? searchParams.page[0]
          : searchParams.page,
      ) || 1;
    const query = Array.isArray(searchParams.query)
      ? searchParams.query[0]
      : searchParams.query;
    return getProducts(page, false, query);
  });

  return (
    <div className="container mx-auto py-10 px-4 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
        <h1 className="text-3xl font-bold">Products</h1>
        <Suspense>
          <SearchSelector
            placeholder="Search products..."
            apiEndpoint="/api/products/search"
          />
        </Suspense>
      </div>
      <Suspense fallback={<ProductsFallback />}>
        <ProductsManagement dataPromise={dataPromise} />
      </Suspense>
    </div>
  );
}
