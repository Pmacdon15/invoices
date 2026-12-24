"use client";

import { useAuth, useOrganization } from "@clerk/nextjs";
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  FileText,
  Package,
  User,
} from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { use } from "react";
import type {
  Customer,
  FullQuote,
  PaginatedValue,
  Product,
  Result,
} from "@/dal/types";
import { addressLines } from "@/lib/address";
import { lineItemName } from "@/lib/invoice-totals";
import { formatValidUntil, isQuoteExpired } from "@/lib/quote-expiry";
import { quoteLabel } from "@/lib/quote-number";
import { ConvertQuoteButton } from "./buttons/convert-quote-button";
import { DownloadQuotePDFButton } from "./buttons/download-quote-pdf-button";
import { SendQuoteButton } from "./buttons/send-quote-button";
import { EditQuoteDialog } from "./edit-quote-dialog";
import { QuoteStatusUpdater } from "./quote-status-updater";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

export function QuoteDetails({
  quotePromise,
  customersPromise,
  productsPromise,
}: {
  quotePromise: Promise<Result<FullQuote>>;
  customersPromise: Promise<Result<PaginatedValue<Customer>>>;
  productsPromise: Promise<Result<PaginatedValue<Product>>>;
}) {
  const { has } = useAuth();
  const { organization } = useOrganization();
  const { data: quote, error } = use(quotePromise);
  const hasSendEmail = has({ feature: "send_email" });

  if (error !== null || !quote) {
    return (
      <div className="text-destructive p-8 border border-dashed rounded-lg text-center">
        {error || "Quote not found"}
      </div>
    );
  }

  const currencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });
  const label = quoteLabel(quote);
  const isConverted = quote.status === "converted";
  const subtotal = quote.items.reduce(
    (sum, item) => sum + item.quantity * item.unit_price,
    0,
  );
  const formattedCreatedAt = new Date(quote.created_at).toLocaleDateString(
    "en-US",
    {
      year: "numeric",
      month: "short",
      day: "numeric",
    },
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="w-full md:w-auto shrink-0">
          <h1 className="text-3xl md:text-4xl font-black mb-2 uppercase tracking-tight whitespace-nowrap">
            Quote {label}
          </h1>
          <p className="font-mono text-muted-foreground text-xs break-all">
            ID: {quote.id}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-between md:justify-end">
          {!isConverted && (
            <EditQuoteDialog
              quote={quote}
              customersPromise={customersPromise}
              productsPromise={productsPromise}
            />
          )}
          {hasSendEmail && !isConverted && (
            <SendQuoteButton
              quoteId={quote.id}
              currentStatus={quote.status}
              customerEmail={quote.customer.email}
            />
          )}
          <DownloadQuotePDFButton quoteId={quote.id} quoteLabel={label} />
          {!isConverted && (
            <ConvertQuoteButton quoteId={quote.id} quoteLabel={label} />
          )}
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              {isQuoteExpired(quote) && (
                <Badge variant="destructive" data-testid="expired-badge">
                  Expired
                </Badge>
              )}
              <QuoteStatusUpdater
                quoteId={quote.id}
                currentStatus={quote.status}
              />
            </div>
            <p className="text-xs md:text-sm text-muted-foreground flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              {formattedCreatedAt}
            </p>
          </div>
        </div>
      </div>

      {isConverted && quote.converted_invoice_id && (
        <div
          data-testid="converted-banner"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>
              This quote has been converted to an invoice
              {quote.converted_at
                ? ` on ${new Date(quote.converted_at).toLocaleDateString(
                    "en-US",
                    {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    },
                  )}`
                : ""}
              .
            </span>
          </div>
          <Button asChild size="sm">
            <Link href={`/invoices/${quote.converted_invoice_id}` as Route}>
              View Invoice
            </Link>
          </Button>
        </div>
      )}

      <div
        id="quote-content"
        className="space-y-6 bg-background p-4 md:p-8 rounded-xl border border-muted/20"
      >
        <div className="flex flex-col gap-4">
          {organization?.imageUrl && !!organization?.hasImage && (
            <Image
              src={organization.imageUrl}
              alt="Organization Logo"
              width={200}
              height={100}
              className="h-12 md:h-16 w-auto object-contain"
            />
          )}
          <h2 className="text-xl md:text-2xl font-bold">
            {organization?.name}
          </h2>
          <div className="flex flex-wrap gap-x-8 gap-y-1 text-sm">
            <p>
              <span className="text-muted-foreground">Quote </span>
              <span className="font-bold">{label}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Date </span>
              <span className="font-bold">{formattedCreatedAt}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Valid Until </span>
              <span className="font-bold">
                {formatValidUntil(quote.valid_until)}
              </span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="shadow-sm border-muted/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                <User className="h-4 w-4" /> Prepared For
              </CardTitle>
            </CardHeader>
            <CardContent>
              <h3 className="text-xl font-bold">{quote.customer.name}</h3>
              <p className="text-muted-foreground">{quote.customer.email}</p>
              {quote.customer.phone && (
                <p className="text-muted-foreground">{quote.customer.phone}</p>
              )}
              {addressLines(quote.customer).map((line) => (
                <p key={line} className="text-sm text-muted-foreground">
                  {line}
                </p>
              ))}
            </CardContent>
          </Card>

          <Card className="shadow-sm border-muted/50 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                <CreditCard className="h-4 w-4" /> Quote Total
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground uppercase font-black">
                Estimated Total
              </p>
              <div className="text-3xl font-black text-primary">
                {currencyFormatter.format(quote.total)}
              </div>
              {quote.total_override !== null &&
                quote.total_override !== undefined && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Manual total (line items and tax not used)
                  </p>
                )}
            </CardContent>
          </Card>
        </div>

        <Card className="shadow-sm border-muted/50 overflow-hidden">
          <CardHeader>
            <CardTitle className="text-sm font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
              <Package className="h-4 w-4" /> Line Items
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="md:hidden divide-y">
              {quote.items.map((item) => (
                <div key={item.id} className="p-4 space-y-2">
                  <div className="flex justify-between items-start">
                    <div className="font-bold pr-2">{lineItemName(item)}</div>
                    <div className="font-black text-primary">
                      {currencyFormatter.format(
                        item.quantity * item.unit_price,
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      {item.quantity} x{" "}
                      {currencyFormatter.format(item.unit_price)}
                    </span>
                    <span className="font-mono uppercase">
                      {item.product_id
                        ? `ID: ${item.product_id.slice(0, 8)}`
                        : "One-off"}
                    </span>
                  </div>
                </div>
              ))}
              <div className="bg-muted/10 p-4 space-y-2 text-sm border-t">
                {Number(quote.tax_rate) > 0 ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Subtotal</span>
                      <span>{currencyFormatter.format(subtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Tax ({quote.tax_rate}%)
                      </span>
                      <span>
                        {currencyFormatter.format(
                          subtotal * (Number(quote.tax_rate) / 100),
                        )}
                      </span>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between items-center font-bold text-base pt-1 border-t">
                  <span className="uppercase text-xs font-black tracking-wider">
                    Estimated Total
                  </span>
                  <span className="text-xl font-black text-primary">
                    {currencyFormatter.format(quote.total)}
                  </span>
                </div>
              </div>
            </div>

            <table className="hidden md:table w-full text-sm">
              <thead className="bg-muted/40 border-y">
                <tr>
                  <th className="px-6 py-3 text-left font-bold uppercase tracking-wider text-xs">
                    Description
                  </th>
                  <th className="px-6 py-3 text-center font-bold uppercase tracking-wider text-xs">
                    Qty
                  </th>
                  <th className="px-6 py-3 text-right font-bold uppercase tracking-wider text-xs">
                    Price
                  </th>
                  <th className="px-6 py-3 text-right font-bold uppercase tracking-wider text-xs">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {quote.items.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-muted/20 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="font-bold">{lineItemName(item)}</div>
                      <div className="text-xs text-muted-foreground">
                        {item.product_id
                          ? `Product ID: ${item.product_id.slice(0, 8)}`
                          : "One-off item"}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">{item.quantity}</td>
                    <td className="px-6 py-4 text-right">
                      {currencyFormatter.format(item.unit_price)}
                    </td>
                    <td className="px-6 py-4 text-right font-bold">
                      {currencyFormatter.format(
                        item.quantity * item.unit_price,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted/30 border-t border-muted/50 font-bold">
                {Number(quote.tax_rate) > 0 ? (
                  <>
                    <tr className="text-muted-foreground text-xs uppercase">
                      <td colSpan={3} className="px-6 py-3 text-right">
                        Subtotal
                      </td>
                      <td className="px-6 py-3 text-right">
                        {currencyFormatter.format(subtotal)}
                      </td>
                    </tr>
                    <tr className="text-muted-foreground text-xs uppercase">
                      <td colSpan={3} className="px-6 py-3 text-right">
                        Tax ({quote.tax_rate}%)
                      </td>
                      <td className="px-6 py-3 text-right">
                        {currencyFormatter.format(
                          subtotal * (Number(quote.tax_rate) / 100),
                        )}
                      </td>
                    </tr>
                  </>
                ) : null}
                <tr className="border-t bg-primary/5">
                  <td
                    colSpan={3}
                    className="px-6 py-4 text-right uppercase tracking-wider text-sm text-muted-foreground font-black"
                  >
                    Estimated Total
                  </td>
                  <td className="px-6 py-4 text-right text-xl text-primary font-black">
                    {currencyFormatter.format(quote.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </CardContent>
        </Card>

        {quote.notes && (
          <Card className="shadow-sm border-muted/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                <FileText className="h-4 w-4" /> Notes &amp; Terms
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground whitespace-pre-line">
                {quote.notes}
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
