import { Suspense } from "react";
import InvoicesFallback from "@/components/fallbacks/invoices-fallback";
import { InvoicePrefixSetting } from "@/components/invoice-prefix-setting";
import { InvoicesManagement } from "@/components/management/invoices-management";
import { SearchSelector } from "@/components/ui/search-selector";
import { getCustomers } from "@/dal/customers";
import { getInvoices } from "@/dal/invoices";
import { getOrgSettingsDal } from "@/dal/org-settings";
import { getProducts } from "@/dal/products";

export default function InvoicesPage(props: PageProps<"/invoices">) {
  const invoicesPromise = props.searchParams.then((params) => {
    const page =
      Number(Array.isArray(params.page) ? params.page[0] : params.page) || 1;
    const query = Array.isArray(params.query) ? params.query[0] : params.query;
    return getInvoices(page, query);
  });

  const customersPromise = getCustomers(1, true);
  const productsPromise = getProducts(1, true);
  const settingsPromise = getOrgSettingsDal();

  return (
    <div className="container mx-auto py-10 px-4 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
        <h1 className="text-3xl font-bold">Invoices</h1>
        <div className="flex items-center gap-2">
          <Suspense>
            <InvoicePrefixSetting settingsPromise={settingsPromise} />
          </Suspense>
          <Suspense>
            <SearchSelector
              placeholder="Search invoices..."
              apiEndpoint="/api/invoices/search"
            />
          </Suspense>
        </div>
      </div>
      <Suspense fallback={<InvoicesFallback />}>
        <InvoicesManagement
          invoicesPromise={invoicesPromise}
          customersPromise={customersPromise}
          productsPromise={productsPromise}
        />
      </Suspense>
    </div>
  );
}
