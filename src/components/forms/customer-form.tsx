"use client";

import { useAuth } from "@clerk/nextjs";
import { useForm } from "@tanstack/react-form";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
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
import { CreateCustomerSchema } from "@/dal/schema";
import type { Customer } from "@/dal/types";
import { cn } from "@/lib/utils";
import { useCreateCustomer, useUpdateCustomer } from "@/mutations/customers";

/** The optional contact fields, in the order the form shows them. */
const CONTACT_FIELDS = [
  {
    name: "phone",
    label: "Phone",
    placeholder: "+1 403 555 0100",
    type: "tel",
    autoComplete: "tel",
  },
  {
    name: "address_line1",
    label: "Address",
    placeholder: "123 Main St",
    autoComplete: "address-line1",
  },
  {
    name: "address_line2",
    label: "Address Line 2",
    placeholder: "Suite 400",
    autoComplete: "address-line2",
  },
  {
    name: "city",
    label: "City",
    placeholder: "Calgary",
    autoComplete: "address-level2",
  },
  {
    name: "region",
    label: "Province / State",
    placeholder: "AB",
    autoComplete: "address-level1",
  },
  {
    name: "postal_code",
    label: "Postal Code",
    placeholder: "T2P 1J9",
    autoComplete: "postal-code",
  },
  {
    name: "country",
    label: "Country",
    placeholder: "Canada",
    autoComplete: "country-name",
  },
] as const;

type ContactFieldName = (typeof CONTACT_FIELDS)[number]["name"];

function contactDefaults(customer?: Customer) {
  return Object.fromEntries(
    CONTACT_FIELDS.map(({ name }) => [name, customer?.[name] ?? ""]),
  ) as Record<ContactFieldName, string>;
}

function hasContactDetails(customer?: Customer) {
  return CONTACT_FIELDS.some(({ name }) => Boolean(customer?.[name]?.trim()));
}

function validateCustomerField(fieldName: "name" | "email", value: string) {
  const result = CreateCustomerSchema.shape[fieldName].safeParse(value);
  return result.success ? undefined : result.error.issues[0].message;
}

interface CustomerFormProps {
  orgId?: string;
  onOptimistic?: (data: Customer) => void;
  onCreated?: (data: Customer) => void;
  isModal?: boolean;
  initialData?: Customer;
}

export function CustomerForm({
  orgId,
  onOptimistic,
  onCreated,
  isModal,
  initialData,
}: CustomerFormProps) {
  const { orgId: authOrgId } = useAuth();
  const resolvedOrgId = orgId || authOrgId || "";
  const idPrefix = useId();
  const { mutate: createMutate, isPending: isCreating } = useCreateCustomer();
  const { mutate: updateMutate, isPending: isUpdating } = useUpdateCustomer();
  const isPending = isCreating || isUpdating;

  const [showContactDetails, setShowContactDetails] = useState(() =>
    hasContactDetails(initialData),
  );
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  const form = useForm({
    defaultValues: initialData
      ? {
          name: initialData.name,
          email: initialData.email,
          ...contactDefaults(initialData),
        }
      : {
          name: "",
          email: "",
          ...contactDefaults(),
        },
    onSubmit: async ({ value }) => {
      const status = initialData ? initialData.status : "active";
      const parsed = CreateCustomerSchema.safeParse({ ...value, status });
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

      const fullData: Customer = {
        ...value,
        id: initialData ? initialData.id : crypto.randomUUID(),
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
          ...value,
          id: initialData.id,
          status: initialData.status,
        });
      } else if (onCreated) {
        createMutate(
          { ...value, status: "active" },
          { onSuccess: (created) => onCreated(created) },
        );
      } else {
        createMutate({ ...value, status: "active" });
      }
    },
  });

  const contactRegionId = `${idPrefix}-contact-fields`;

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
                  Company Name <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id={inputId}
                  name={field.name}
                  required
                  autoComplete="organization"
                  aria-invalid={error ? "true" : "false"}
                  aria-describedby={error ? errorId : undefined}
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur();
                    if (field.state.meta.isDirty) {
                      setErrors((prev) => ({
                        ...prev,
                        name: validateCustomerField("name", field.state.value),
                      }));
                    }
                  }}
                  onChange={(e) => {
                    const next = e.target.value;
                    field.handleChange(next);
                    if (errors.name) {
                      setErrors((prev) => ({
                        ...prev,
                        name: validateCustomerField("name", next),
                      }));
                    }
                  }}
                  placeholder="Acme Corp"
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

        <form.Field name="email">
          {(field) => {
            const error = errors.email;
            const inputId = `${idPrefix}-email`;
            const errorId = `${inputId}-error`;
            return (
              <div className="space-y-2">
                <Label htmlFor={inputId}>
                  Email Address <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id={inputId}
                  name={field.name}
                  type="email"
                  required
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={error ? "true" : "false"}
                  aria-describedby={error ? errorId : undefined}
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur();
                    if (field.state.meta.isDirty) {
                      setErrors((prev) => ({
                        ...prev,
                        email: validateCustomerField(
                          "email",
                          field.state.value,
                        ),
                      }));
                    }
                  }}
                  onChange={(e) => {
                    const next = e.target.value;
                    field.handleChange(next);
                    if (errors.email) {
                      setErrors((prev) => ({
                        ...prev,
                        email: validateCustomerField("email", next),
                      }));
                    }
                  }}
                  placeholder="billing@acme.com"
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

        <div className="pt-1">
          <button
            type="button"
            aria-expanded={showContactDetails}
            aria-controls={contactRegionId}
            onClick={() => setShowContactDetails((prev) => !prev)}
            className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            {showContactDetails ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            Add phone &amp; address (optional)
          </button>

          {showContactDetails && (
            <div
              id={contactRegionId}
              className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              {CONTACT_FIELDS.map((contact) => (
                <form.Field key={contact.name} name={contact.name}>
                  {(field) => {
                    const inputId = `${idPrefix}-${contact.name}`;
                    return (
                      <div className="space-y-2">
                        <Label htmlFor={inputId}>{contact.label}</Label>
                        <Input
                          id={inputId}
                          name={field.name}
                          type={"type" in contact ? contact.type : "text"}
                          autoComplete={contact.autoComplete}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder={contact.placeholder}
                        />
                      </div>
                    );
                  }}
                </form.Field>
              ))}
            </div>
          )}
        </div>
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
            "Update Customer"
          ) : (
            "Save Customer"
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
          {initialData ? "Edit Customer" : "Add New Customer"}
        </CardTitle>
        <CardDescription>
          {initialData
            ? "Update the customer's details below."
            : "Enter the customer's details to add them to your database."}
        </CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
