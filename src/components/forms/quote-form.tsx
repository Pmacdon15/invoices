"use client";

import { useAuth } from "@clerk/nextjs";
import { useForm } from "@tanstack/react-form";
import { Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { startTransition, use, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CreateQuoteSchema } from "@/dal/schema";
import type {
  CreateQuoteInput,
  Customer,
  FullQuote,
  PaginatedValue,
  Product,
  Quote,
  Result,
} from "@/dal/types";
import { toIsoDate } from "@/lib/payment-terms";
import {
  formatValidUntil,
  presetForValidUntil,
  QUOTE_VALIDITY_LABELS,
  QUOTE_VALIDITY_PRESETS,
  type QuoteValidityPreset,
  validUntilForPreset,
} from "@/lib/quote-expiry";
import { cn } from "@/lib/utils";
import { useCreateQuote, useUpdateQuote } from "@/mutations/quotes";
import { CreateCustomerDialog } from "../create-customer-dialog";
import { CreateProductDialog } from "../create-product-dialog";

type RowMeta = {
  key: string;
  mode: "catalog" | "custom";
};

interface QuoteFormProps {
  customersPromise: Promise<Result<PaginatedValue<Customer>>>;
  productsPromise: Promise<Result<PaginatedValue<Product>>>;
  onOptimistic?: (data: Quote) => void;
  isModal?: boolean;
  initialData?: FullQuote;
}

export function QuoteForm({
  customersPromise,
  productsPromise,
  onOptimistic,
  isModal,
  initialData,
}: QuoteFormProps) {
  const { orgId } = useAuth();
  const { mutate: createMutate, isPending: isCreating } = useCreateQuote();
  const { mutate: updateMutate, isPending: isUpdating } = useUpdateQuote();

  const isPending = isCreating || isUpdating;

  const { data: customers, error: customerError } = use(customersPromise);
  const { data: products, error: productsError } = use(productsPromise);

  const [addedCustomers, setAddedCustomers] = useState<Customer[]>([]);
  const [addedProducts, setAddedProducts] = useState<Product[]>([]);

  const initialCustomers = customerError === null ? customers.data : [];
  const initialProducts = productsError === null ? products.data : [];

  const addedCustomerIds = new Set(addedCustomers.map((c) => c.id));
  const availableCustomers = [
    ...addedCustomers,
    ...initialCustomers.filter((c) => !addedCustomerIds.has(c.id)),
  ];

  const addedProductIds = new Set(addedProducts.map((p) => p.id));
  const availableProducts = [
    ...addedProducts,
    ...initialProducts.filter((p) => !addedProductIds.has(p.id)),
  ];

  const quoteDate = toIsoDate(
    initialData ? new Date(initialData.created_at) : new Date(),
  ) as string;
  const [validityPreset, setValidityPreset] = useState<QuoteValidityPreset>(
    () => presetForValidUntil(initialData?.valid_until, quoteDate),
  );

  const initialHasProducts = initialProducts.length > 0;
  const [rowMeta, setRowMeta] = useState<RowMeta[]>(() =>
    initialData
      ? initialData.items.map((item, idx) => ({
          key: `row-${idx}`,
          mode: !item.product_id && item.description ? "custom" : "catalog",
        }))
      : [
          {
            key: "row-0",
            mode: initialHasProducts ? "catalog" : "custom",
          },
        ],
  );
  const nextRowIdRef = useRef(rowMeta.length);

  const form = useForm({
    defaultValues: initialData
      ? ({
          customer_id: initialData.customer_id,
          status: initialData.status,
          tax_rate: initialData.tax_rate ?? 0,
          total_override: initialData.total_override ?? null,
          valid_until: initialData.valid_until ?? null,
          notes: initialData.notes ?? null,
          items: initialData.items.map((item) => ({
            product_id: item.product_id ?? null,
            description: item.description ?? null,
            quantity: item.quantity,
            unit_price: item.unit_price,
          })),
        } as CreateQuoteInput)
      : ({
          customer_id: "",
          status: "draft" as const,
          tax_rate: 0,
          total_override: null,
          valid_until: null,
          notes: null,
          items: initialHasProducts
            ? [{ product_id: "", quantity: 1, unit_price: 0 }]
            : [
                {
                  product_id: null,
                  description: "",
                  quantity: 1,
                  unit_price: 0,
                },
              ],
        } as CreateQuoteInput),
    validators: {
      onSubmit: ({ value }) => {
        const result = CreateQuoteSchema.safeParse(value);
        if (!result.success) {
          return result.error.issues[0].message;
        }
        return undefined;
      },
    },

    onSubmit: async ({ value }) => {
      if (onOptimistic) {
        const selectedCustomer = availableCustomers.find(
          (c) => c.id === value.customer_id,
        );
        // Validation has passed, so quantity, price and tax are all set.
        /* v8 ignore start -- @preserve */
        const subtotal = value.items.reduce(
          (sum, item) => sum + (item.quantity || 0) * (item.unit_price || 0),
          0,
        );
        const taxRate = value.tax_rate ?? 0;
        /* v8 ignore stop -- @preserve */
        const totalAmount =
          value.total_override ?? subtotal + (subtotal * taxRate) / 100;

        startTransition(() => {
          onOptimistic({
            id: initialData ? initialData.id : `opt-${crypto.randomUUID()}`,
            customer_id: value.customer_id,
            org_id: orgId,
            status: value.status,
            tax_rate: taxRate,
            total: totalAmount,
            total_override: value.total_override ?? null,
            valid_until: value.valid_until ?? null,
            notes: value.notes ?? null,
            quote_number: initialData?.quote_number ?? null,
            quote_prefix: initialData?.quote_prefix ?? null,
            converted_invoice_id: initialData?.converted_invoice_id ?? null,
            converted_at: initialData?.converted_at ?? null,
            created_at: initialData
              ? initialData.created_at
              : new Date().toISOString(),
            customer: selectedCustomer,
          } as Quote);
        });

        if (initialData) {
          updateMutate({ ...value, id: initialData.id });
        } else {
          createMutate(value);
        }
        return;
      }

      if (initialData) {
        updateMutate({ ...value, id: initialData.id });
      } else {
        createMutate(value);
      }
    },
  });

  if (productsError !== null) {
    return (
      <div className="flex flex-col items-center justify-center p-8 border rounded-lg bg-muted/20">
        <p className="text-destructive mb-4">{productsError}</p>
      </div>
    );
  }

  const resolvedOrgId = orgId ?? "";

  const handleCustomerCreated = (created: Customer) => {
    setAddedCustomers((prev) => [
      created,
      ...prev.filter((c) => c.id !== created.id),
    ]);
    form.setFieldValue("customer_id", created.id);
  };

  const handleProductCreated = (created: Product) => {
    setAddedProducts((prev) => [
      created,
      ...prev.filter((p) => p.id !== created.id),
    ]);
    const currentItems = form.getFieldValue("items");
    const emptyIdx = currentItems.findIndex(
      (item) => !item.product_id && !item.description?.trim(),
    );
    if (emptyIdx !== -1) {
      setRowMeta((prev) =>
        prev.map((meta, idx) =>
          idx === emptyIdx ? { ...meta, mode: "catalog" } : meta,
        ),
      );
      form.setFieldValue(`items[${emptyIdx}].product_id`, created.id);
      form.setFieldValue(`items[${emptyIdx}].description`, null);
      form.setFieldValue(
        `items[${emptyIdx}].unit_price`,
        Number(created.price),
      );
    } else {
      const key = `row-${nextRowIdRef.current++}`;
      setRowMeta((prev) => [...prev, { key, mode: "catalog" }]);
      form.pushFieldValue("items", {
        product_id: created.id,
        description: null,
        quantity: 1,
        unit_price: Number(created.price),
      });
    }
  };

  const addCatalogItem = () => {
    const key = `row-${nextRowIdRef.current++}`;
    setRowMeta((prev) => [...prev, { key, mode: "catalog" }]);
    form.pushFieldValue("items", {
      product_id: "",
      quantity: 1,
      unit_price: 0,
    });
  };

  const addCustomItem = () => {
    const key = `row-${nextRowIdRef.current++}`;
    setRowMeta((prev) => [...prev, { key, mode: "custom" }]);
    form.pushFieldValue("items", {
      product_id: null,
      description: "",
      quantity: 1,
      unit_price: 0,
    });
  };

  const removeItem = (index: number) => {
    setRowMeta((prev) => prev.filter((_, idx) => idx !== index));
    form.removeFieldValue("items", index);
  };

  const content = (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        form.handleSubmit();
      }}
    >
      <div className="space-y-8">
        <form.Subscribe selector={(state) => state.errors}>
          {(errors) =>
            errors.length > 0 ? (
              <div
                role="alert"
                className="p-3 rounded-md bg-destructive/10 text-destructive text-sm border border-destructive/20 animate-in fade-in slide-in-from-top-1"
              >
                <p className="font-semibold mb-1">
                  Please fix the following issues:
                </p>
                <ul className="list-disc list-inside">
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </div>
            ) : null
          }
        </form.Subscribe>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Customer Selection */}
          <div className="space-y-4">
            <Label htmlFor="customer_id" className="text-base font-semibold">
              Customer
            </Label>
            {availableCustomers.length > 0 ? (
              <form.Field name="customer_id">
                {(field) => (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <Select
                          onValueChange={field.handleChange}
                          value={field.state.value || ""}
                        >
                          <SelectTrigger
                            id="customer_id"
                            className={
                              /* v8 ignore next -- @preserve */
                              field.state.meta.errors.length
                                ? "border-destructive"
                                : ""
                            }
                          >
                            <SelectValue placeholder="Select a customer" />
                          </SelectTrigger>
                          <SelectContent>
                            {availableCustomers.map((customer) => (
                              <SelectItem key={customer.id} value={customer.id}>
                                {customer.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <CreateCustomerDialog
                        orgId={resolvedOrgId}
                        triggerLabel="New"
                        triggerVariant="outline"
                        triggerSize="sm"
                        onCreated={handleCustomerCreated}
                      />
                    </div>
                    {/* Only a form-level validator runs, so field errors stay empty. */}
                    {/* v8 ignore start -- @preserve */}
                    {field.state.meta.errors.length > 0 && (
                      <p className="text-xs text-destructive">
                        {field.state.meta.errors[0]}
                      </p>
                    )}
                    {/* v8 ignore stop -- @preserve */}
                  </div>
                )}
              </form.Field>
            ) : (
              <div className="flex flex-col gap-3 rounded-lg border border-dashed bg-muted/20 p-4">
                <div className="flex items-start gap-3">
                  <UserPlus className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium">No customers yet</p>
                    <p className="text-xs text-muted-foreground">
                      No customers yet — add your first customer right here to
                      keep going.
                    </p>
                  </div>
                </div>
                <div>
                  <CreateCustomerDialog
                    orgId={resolvedOrgId}
                    triggerLabel="Add Customer"
                    triggerSize="sm"
                    onCreated={handleCustomerCreated}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Quote Details */}
          <div className="space-y-4">
            <Label className="text-base font-semibold">Quote Details</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <form.Field name="status">
                {(field) => (
                  <div className="space-y-1">
                    <Label
                      htmlFor="quote_status"
                      className="text-xs uppercase text-muted-foreground font-bold tracking-wider"
                    >
                      Status
                    </Label>
                    <Select
                      onValueChange={(value) =>
                        field.handleChange(
                          value as "draft" | "sent" | "accepted" | "declined",
                        )
                      }
                      value={field.state.value}
                    >
                      <SelectTrigger id="quote_status">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="draft">Draft</SelectItem>
                        <SelectItem value="sent">Sent</SelectItem>
                        <SelectItem value="accepted">Accepted</SelectItem>
                        <SelectItem value="declined">Declined</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </form.Field>

              <form.Field name="tax_rate">
                {(field) => (
                  <div className="space-y-1">
                    <Label
                      htmlFor="tax_rate"
                      className="text-xs uppercase text-muted-foreground font-bold tracking-wider"
                    >
                      Tax Rate (%)
                    </Label>
                    <Input
                      id="tax_rate"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={field.state.value === 0 ? "" : field.state.value}
                      onChange={(e) => {
                        const val = e.target.value;
                        field.handleChange(
                          val === "" ? 0 : Math.max(0, Number(val)),
                        );
                      }}
                    />
                  </div>
                )}
              </form.Field>

              <form.Field name="total_override">
                {(field) => (
                  <div className="space-y-1 sm:col-span-2">
                    <Label
                      htmlFor="total_override"
                      className="text-xs uppercase text-muted-foreground font-bold tracking-wider"
                    >
                      Manual Total (optional)
                    </Label>
                    <Input
                      id="total_override"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="Calculated from items and tax"
                      value={field.state.value ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        field.handleChange(
                          val === "" ? null : Math.max(0, Number(val)),
                        );
                      }}
                    />
                  </div>
                )}
              </form.Field>

              <div className="space-y-1 sm:col-span-2">
                <Label
                  htmlFor="quote_validity"
                  className="text-xs uppercase text-muted-foreground font-bold tracking-wider"
                >
                  Valid Until
                </Label>
                <Select
                  value={validityPreset}
                  onValueChange={(value) => {
                    const next = value as QuoteValidityPreset;
                    setValidityPreset(next);
                    form.setFieldValue(
                      "valid_until",
                      validUntilForPreset(
                        next,
                        quoteDate,
                        form.getFieldValue("valid_until") || quoteDate,
                      ),
                    );
                  }}
                >
                  <SelectTrigger id="quote_validity">
                    <SelectValue placeholder="Select validity" />
                  </SelectTrigger>
                  <SelectContent>
                    {QUOTE_VALIDITY_PRESETS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {QUOTE_VALIDITY_LABELS[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {validityPreset === "custom" && (
                  <form.Field name="valid_until">
                    {(field) => (
                      <Input
                        type="date"
                        aria-label="Valid until date"
                        value={field.state.value ?? ""}
                        onChange={(e) =>
                          field.handleChange(e.target.value || null)
                        }
                      />
                    )}
                  </form.Field>
                )}
                <form.Subscribe selector={(state) => state.values.valid_until}>
                  {(validUntil) => (
                    <p className="text-xs text-muted-foreground">
                      {validUntil
                        ? `Valid until ${formatValidUntil(validUntil)}`
                        : "No expiry"}
                    </p>
                  )}
                </form.Subscribe>
              </div>
            </div>
          </div>
        </div>

        {/* Line Items Section */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <h3 className="text-lg font-semibold">Line Items</h3>
            <div className="flex flex-wrap items-center gap-2">
              {availableProducts.length > 0 && (
                <CreateProductDialog
                  orgId={resolvedOrgId}
                  triggerLabel="New Product"
                  triggerVariant="outline"
                  triggerSize="sm"
                  onCreated={handleProductCreated}
                />
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addCustomItem}
              >
                <Plus className="h-4 w-4 mr-1.5" /> Custom Item
              </Button>
              {availableProducts.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addCatalogItem}
                  className="hover:bg-primary/5 border-primary/20 text-primary"
                >
                  <Plus className="h-4 w-4 mr-1.5" /> Add Item
                </Button>
              )}
            </div>
          </div>

          {availableProducts.length === 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-dashed bg-muted/20 p-3 text-sm">
              <p className="text-muted-foreground">
                No saved products yet — add a product to your catalog or use a
                custom one-off item.
              </p>
              <CreateProductDialog
                orgId={resolvedOrgId}
                triggerLabel="New Product"
                triggerVariant="outline"
                triggerSize="sm"
                onCreated={handleProductCreated}
              />
            </div>
          )}

          <div className="border rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b">
                <tr className="hidden md:table-row">
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                    Product / Item
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground w-24">
                    Qty
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground w-36">
                    Unit Price
                  </th>
                  <th className="px-4 py-3 text-right font-semibold text-muted-foreground w-32">
                    Total
                  </th>
                  <th className="px-4 py-3 w-12 text-center" />
                </tr>
              </thead>
              <tbody className="divide-y bg-card">
                <form.Field name="items" mode="array">
                  {(field) => (
                    <>
                      {field.state.value.map((_, i) => {
                        const meta = rowMeta[i];
                        return (
                          <tr
                            key={meta.key}
                            className="flex flex-col md:table-row p-4 md:p-0 border-b md:border-0 relative gap-2"
                          >
                            <td className="md:px-4 md:py-3 py-1">
                              {meta.mode === "custom" ? (
                                <div className="space-y-1">
                                  <span className="text-xs font-medium text-muted-foreground md:hidden">
                                    Item Description
                                  </span>
                                  <form.Field name={`items[${i}].description`}>
                                    {(subField) => (
                                      <div className="flex items-center gap-2">
                                        <Input
                                          aria-label="Item description"
                                          placeholder="Custom item description"
                                          value={subField.state.value ?? ""}
                                          onChange={(e) =>
                                            subField.handleChange(
                                              e.target.value,
                                            )
                                          }
                                        />
                                        <span className="text-xs text-muted-foreground shrink-0">
                                          (one-off)
                                        </span>
                                      </div>
                                    )}
                                  </form.Field>
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <span className="text-xs font-medium text-muted-foreground md:hidden">
                                    Product
                                  </span>
                                  <form.Field name={`items[${i}].product_id`}>
                                    {(subField) => (
                                      <Select
                                        onValueChange={(val) => {
                                          subField.handleChange(val);
                                          const product =
                                            availableProducts.find(
                                              (p) => p.id === val,
                                            );
                                          // Only listed products can be picked.
                                          /* v8 ignore next -- @preserve */
                                          if (product) {
                                            form.setFieldValue(
                                              `items[${i}].unit_price`,
                                              Number(product.price),
                                            );
                                          }
                                        }}
                                        value={subField.state.value ?? ""}
                                      >
                                        <SelectTrigger>
                                          <SelectValue placeholder="Select product" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {availableProducts.map((product) => (
                                            <SelectItem
                                              key={product.id}
                                              value={product.id}
                                            >
                                              {product.name}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    )}
                                  </form.Field>
                                </div>
                              )}
                            </td>
                            <td className="md:px-4 md:py-3 py-1">
                              <div className="space-y-1">
                                <span className="text-xs font-medium text-muted-foreground md:hidden">
                                  Qty
                                </span>
                                <form.Field name={`items[${i}].quantity`}>
                                  {(subField) => (
                                    <Input
                                      type="number"
                                      min="1"
                                      inputMode="numeric"
                                      aria-label="Quantity"
                                      placeholder="1"
                                      value={
                                        subField.state.value === 0
                                          ? ""
                                          : subField.state.value
                                      }
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        subField.handleChange(
                                          val === ""
                                            ? 0
                                            : Math.max(0, Number(val)),
                                        );
                                      }}
                                      onBlur={() => {
                                        if (!subField.state.value)
                                          subField.handleChange(0);
                                      }}
                                    />
                                  )}
                                </form.Field>
                              </div>
                            </td>
                            <td className="md:px-4 md:py-3 py-1">
                              <div className="space-y-1">
                                <span className="text-xs font-medium text-muted-foreground md:hidden">
                                  Unit Price
                                </span>
                                <form.Field name={`items[${i}].unit_price`}>
                                  {(subField) => (
                                    <div className="relative">
                                      <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
                                      >
                                        $
                                      </span>
                                      <Input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        inputMode="decimal"
                                        aria-label="Unit price"
                                        placeholder="0.00"
                                        className="pl-7"
                                        value={
                                          subField.state.value === 0
                                            ? ""
                                            : subField.state.value
                                        }
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          subField.handleChange(
                                            val === ""
                                              ? 0
                                              : Math.max(0, Number(val)),
                                          );
                                        }}
                                        onBlur={() => {
                                          if (!subField.state.value)
                                            subField.handleChange(0);
                                        }}
                                      />
                                    </div>
                                  )}
                                </form.Field>
                              </div>
                            </td>
                            <td className="md:px-4 md:py-3 py-1 md:text-right font-semibold">
                              <div className="flex items-center justify-between md:block">
                                <span className="text-xs font-medium text-muted-foreground md:hidden">
                                  Line Total
                                </span>
                                <form.Subscribe
                                  selector={(state) => state.values.items[i]}
                                >
                                  {(item) => (
                                    <span>
                                      {new Intl.NumberFormat("en-US", {
                                        style: "currency",
                                        currency: "USD",
                                      }).format(
                                        (item?.quantity || 0) *
                                          (item?.unit_price || 0),
                                      )}
                                    </span>
                                  )}
                                </form.Subscribe>
                              </div>
                            </td>
                            <td className="p-2 text-center">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Remove line item"
                                onClick={() => removeItem(i)}
                                disabled={field.state.value.length === 1}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </>
                  )}
                </form.Field>
              </tbody>
            </table>
          </div>

          <form.Subscribe
            selector={(state) =>
              [
                state.values.items,
                state.values.tax_rate,
                state.values.total_override,
              ] as const
            }
          >
            {([items, taxRateVal, totalOverride]) => {
              const subtotal = items.reduce(
                (sum, item) =>
                  sum + (item.quantity || 0) * (item.unit_price || 0),
                0,
              );
              // The tax field always holds a number (0 when cleared).
              /* v8 ignore next -- @preserve */
              const taxRate = Number(taxRateVal ?? 0);
              const taxAmount = subtotal * (taxRate / 100);
              const grandTotal = totalOverride ?? subtotal + taxAmount;

              return (
                <div className="flex justify-end p-6 bg-muted/20 border rounded-xl">
                  <div className="flex flex-col gap-2 items-end w-64">
                    <div className="flex justify-between w-full text-sm text-muted-foreground">
                      <span>Subtotal:</span>
                      <span>
                        {new Intl.NumberFormat("en-US", {
                          style: "currency",
                          currency: "USD",
                        }).format(subtotal)}
                      </span>
                    </div>
                    {taxRate > 0 && (
                      <div className="flex justify-between w-full text-sm text-muted-foreground">
                        <span>Tax ({taxRate}%):</span>
                        <span>
                          {new Intl.NumberFormat("en-US", {
                            style: "currency",
                            currency: "USD",
                          }).format(taxAmount)}
                        </span>
                      </div>
                    )}
                    <div className="border-t w-full my-1" />
                    <div className="flex justify-between w-full items-baseline">
                      <span className="text-xs text-muted-foreground uppercase font-black tracking-widest">
                        Grand Total
                      </span>
                      <span className="text-3xl font-black text-primary">
                        {new Intl.NumberFormat("en-US", {
                          style: "currency",
                          currency: "USD",
                        }).format(grandTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            }}
          </form.Subscribe>
        </div>

        {/* Notes / Terms Section */}
        <form.Field name="notes">
          {(field) => (
            <div className="space-y-2">
              <Label htmlFor="quote_notes" className="text-base font-semibold">
                Notes &amp; Terms
              </Label>
              <textarea
                id="quote_notes"
                rows={3}
                placeholder="Optional scope, terms, or notes for the customer..."
                className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                value={field.state.value ?? ""}
                onChange={(e) => field.handleChange(e.target.value || null)}
              />
            </div>
          )}
        </form.Field>
      </div>

      <div
        className={cn(
          "flex justify-end gap-3 mt-8",
          isModal && "pt-4 border-t",
        )}
      >
        <Button type="submit" size="lg" disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Saving...
            </>
          ) : initialData ? (
            "Update Quote"
          ) : (
            "Create Quote"
          )}
        </Button>
      </div>
    </form>
  );

  if (isModal) {
    return content;
  }

  return (
    <Card className="max-w-4xl mx-auto shadow-lg border-muted/50">
      <CardHeader>
        <CardTitle className="text-2xl font-bold">
          <h1>{initialData ? "Edit Quote" : "Create New Quote"}</h1>
        </CardTitle>
        <CardDescription>
          {initialData
            ? "Update the quote details below."
            : "Generate a new quote by selecting a customer and adding products."}
        </CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
