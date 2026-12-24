"use client";

import { useAuth } from "@clerk/nextjs";
import { PlusCircle } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { ProductForm } from "@/components/forms/product-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Product } from "@/dal/types";

interface CreateProductDialogProps {
  orgId?: string;
  onOptimistic?: (newProduct: Product) => void;
  onCreated?: (created: Product) => void;
  triggerLabel?: string;
  triggerVariant?: ComponentProps<typeof Button>["variant"];
  triggerSize?: ComponentProps<typeof Button>["size"];
}

export function CreateProductDialog({
  orgId,
  onOptimistic,
  onCreated,
  triggerLabel = "Add Product",
  triggerVariant = "default",
  triggerSize = "default",
}: CreateProductDialogProps) {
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
          <DialogTitle>Add New Product</DialogTitle>
          <DialogDescription>
            Define a new product or service for your invoices.
          </DialogDescription>
        </DialogHeader>
        <ProductForm
          isModal
          orgId={resolvedOrgId}
          onOptimistic={(newProduct) => {
            onOptimistic?.(newProduct);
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
