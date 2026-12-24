"use client";

import { useAuth } from "@clerk/nextjs";
import { PlusCircle } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { CustomerForm } from "@/components/forms/customer-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Customer } from "@/dal/types";

interface CreateCustomerDialogProps {
  orgId?: string;
  onOptimistic?: (newCustomer: Customer) => void;
  onCreated?: (created: Customer) => void;
  triggerLabel?: string;
  triggerVariant?: ComponentProps<typeof Button>["variant"];
  triggerSize?: ComponentProps<typeof Button>["size"];
}

export function CreateCustomerDialog({
  orgId,
  onOptimistic,
  onCreated,
  triggerLabel = "Add Customer",
  triggerVariant = "default",
  triggerSize = "default",
}: CreateCustomerDialogProps) {
  const { orgId: authOrgId } = useAuth();
  const resolvedOrgId = orgId || authOrgId || "";
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={triggerVariant}
          size={triggerSize}
          className="flex items-center gap-2"
        >
          <PlusCircle className="h-4 w-4" /> {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>Add New Customer</DialogTitle>
          <DialogDescription>
            Enter the customer's details to add them to your database.
          </DialogDescription>
        </DialogHeader>
        <CustomerForm
          orgId={resolvedOrgId}
          isModal
          onOptimistic={(newCustomer) => {
            onOptimistic?.(newCustomer);
            if (!onCreated) {
              setIsOpen(false);
            }
          }}
          onCreated={
            onCreated
              ? (created) => {
                  onCreated(created);
                  setIsOpen(false);
                }
              : undefined
          }
        />
      </DialogContent>
    </Dialog>
  );
}
