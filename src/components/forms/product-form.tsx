"use client";

import { useAuth } from "@clerk/nextjs";
import { useForm } from "@tanstack/react-form";
import { Loader2 } from "lucide-react";
import { startTransition, useId, useState } from "react";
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
import { CreateProductSchema } from "@/dal/schema";
import type { Product } from "@/dal/types";
import { cn } from "@/lib/utils";
import { useCreateProduct, useUpdateProduct } from "@/mutations/products";

function validateProductField(fieldName: "name" | "price", value: string) {
  const result = CreateProductSchema.shape[fieldName].safeParse(value);
  return result.success ? undefined : result.error.issues[0].message;
}

interface ProductFormProps {
  orgId?: string;
  onOptimistic?: (data: Product) => void;
  onCreated?: (data: Product) => void;
  isModal?: boolean;
  initialData?: Product;
}

export function ProductForm({
  orgId,
  onOptimistic,
  onCreated,
  isModal,
  initialData,
}: ProductFormProps) {
  const { orgId: authOrgId } = useAuth();
  const resolvedOrgId = orgId || authOrgId || "";
  const idPrefix = useId();
  const { mutate: createMutate, isPending: isCreating } = useCreateProduct();
  const { mutate: updateMutate, isPending: isUpdating } = useUpdateProduct();
  const isPending = isCreating || isUpdating;

  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  const form = useForm({
    defaultValues: initialData
      ? {
          name: initialData.name,
          price: String(initialData.price),
        }
      : {
          name: "",
          price: "",
        },
    onSubmit: async ({ value }) => {
      const status = initialData ? initialData.status : "active";
      const parsed = CreateProductSchema.safeParse({
        name: value.name,
        price: value.price,
        status,
      });
      if (!parsed.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          nextErrors[String(issue.path[0])] = issue.message;
        }
        setErrors(nextErrors);
        const firstKey = Object.keys(nextErrors)[0];
        const firstInput = document.getElementById(`${idPrefix}-${firstKey}`);
        // Invalid required inputs are always mounted in the form.
        /* v8 ignore next -- @preserve */
        firstInput?.focus();
        return;
      }

      setErrors({});
      const numericPrice = parsed.data.price;

      const fullData: Product = {
        name: value.name,
        id: initialData ? initialData.id : crypto.randomUUID(),
        price: numericPrice,
        org_id: resolvedOrgId,
        status,
      };

      if (onOptimistic) {
        startTransition(() => {
          onOptimistic(fullData);
        });
      }

      if (initialData) {
        updateMutate({
          name: value.name,
          id: initialData.id,
          status: initialData.status,
          price: numericPrice,
        });
      } else if (onCreated) {
        createMutate(
          {
            name: value.name,
            price: numericPrice,
            status: "active",
          },
          { onSuccess: (created) => onCreated(created) },
        );
      } else {
        createMutate({
          name: value.name,
          price: numericPrice,
          status: "active",
        });
      }
    },
  });

  const content = (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        form.handleSubmit();
      }}
    >
      <div className="space-y-4">
        <form.Field name="name">
          {(field) => {
            const error = errors.name;
            const inputId = `${idPrefix}-name`;
            const errorId = `${inputId}-error`;
            return (
              <div className="space-y-2">
                <Label htmlFor={inputId}>
                  Product Name <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id={inputId}
                  name={field.name}
                  required
                  aria-invalid={error ? "true" : "false"}
                  aria-describedby={error ? errorId : undefined}
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur();
                    if (field.state.meta.isDirty) {
                      setErrors((prev) => ({
                        ...prev,
                        name: validateProductField("name", field.state.value),
                      }));
                    }
                  }}
                  onChange={(e) => {
                    const next = e.target.value;
                    field.handleChange(next);
                    if (errors.name) {
                      setErrors((prev) => ({
                        ...prev,
                        name: validateProductField("name", next),
                      }));
                    }
                  }}
                  placeholder="Consulting Fee"
                />
                {error && (
                  <p
                    id={errorId}
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="price">
          {(field) => {
            const error = errors.price;
            const inputId = `${idPrefix}-price`;
            const errorId = `${inputId}-error`;
            return (
              <div className="space-y-2">
                <Label htmlFor={inputId}>
                  Standard Price <span aria-hidden="true">*</span>
                </Label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
                  >
                    $
                  </span>
                  <Input
                    id={inputId}
                    name={field.name}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    required
                    aria-invalid={error ? "true" : "false"}
                    aria-describedby={error ? errorId : undefined}
                    className="pl-7"
                    value={field.state.value}
                    onBlur={() => {
                      field.handleBlur();
                      if (field.state.meta.isDirty) {
                        setErrors((prev) => ({
                          ...prev,
                          price: validateProductField(
                            "price",
                            field.state.value,
                          ),
                        }));
                      }
                    }}
                    onChange={(e) => {
                      const next = e.target.value;
                      field.handleChange(next);
                      if (errors.price) {
                        setErrors((prev) => ({
                          ...prev,
                          price: validateProductField("price", next),
                        }));
                      }
                    }}
                    placeholder="0.00"
                  />
                </div>
                {error && (
                  <p
                    id={errorId}
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>
      </div>

      <div
        className={cn(
          "flex justify-end gap-3 mt-6",
          isModal && "pt-4 border-t",
        )}
      >
        <Button type="submit" disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : initialData ? (
            "Update Product"
          ) : (
            "Save Product"
          )}
        </Button>
      </div>
    </form>
  );

  if (isModal) {
    return content;
  }

  return (
    <Card className="max-w-xl mx-auto">
      <CardHeader>
        <CardTitle>
          {initialData ? "Edit Product" : "Add New Product"}
        </CardTitle>
        <CardDescription>
          {initialData
            ? "Update the product details below."
            : "Define a new product or service for your invoices."}
        </CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
