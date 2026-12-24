"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Edit2, Package } from "lucide-react";
import { useState } from "react";
import { CreateProductDialog } from "@/components/create-product-dialog";
import { DataTable } from "@/components/tables/data-table";
import { Badge } from "@/components/ui/badge";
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
import { cn } from "@/lib/utils";
import DeleteProductButton from "../buttons/delete-product-button";
import { ProductForm } from "../forms/product-form";

const EditProductCell = ({
  product,
  setOptimistic,
}: {
  product: Product;
  setOptimistic: (
    action:
      | { type: "delete"; payload: string }
      | { type: "update"; payload: Product },
  ) => void;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Edit product"
          className="text-muted-foreground hover:text-primary hover:bg-primary/10"
        >
          <Edit2 className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>Edit Product</DialogTitle>
          <DialogDescription>
            Update the product details below.
          </DialogDescription>
        </DialogHeader>
        <ProductForm
          orgId={product.org_id}
          initialData={product}
          isModal
          onOptimistic={(updatedProduct) => {
            setOptimistic({ type: "update", payload: updatedProduct });
            setIsOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
};

interface ProductsTableProps {
  data: Product[];
  totalPages: number;
  currentPage: number;
  totalCount: number;
  orgId?: string;
  onAdd?: (product: Product) => void;
  setOptimistic: (
    action:
      | { type: "delete"; payload: string }
      | { type: "update"; payload: Product },
  ) => void;
}

export function ProductsTable({
  data,
  totalPages,
  currentPage,
  totalCount,
  orgId,
  onAdd,
  setOptimistic,
}: ProductsTableProps) {
  if (!data || data.length < 1) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-10 text-center border-2 border-dashed rounded-xl bg-muted/20">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Package className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <p className="font-semibold text-foreground">No products yet</p>
          <p className="text-sm text-muted-foreground max-w-sm">
            Add your products or services so you can pick them in one click on
            quotes and invoices.
          </p>
        </div>
        <CreateProductDialog
          orgId={orgId}
          triggerLabel="Add Product"
          onOptimistic={onAdd}
        />
      </div>
    );
  }

  const columns: ColumnDef<Product>[] = [
    {
      accessorKey: "name",
      header: "Product Name",
      cell: ({ row }) => (
        <div
          className={cn(
            row.original.status === "disabled" && "opacity-50 grayscale",
          )}
        >
          {row.original.name}
        </div>
      ),
    },
    {
      accessorKey: "price",
      header: "Price",
      cell: ({ row }) => {
        const amount = Number(row.original.price);
        const formatted = new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
        }).format(amount);

        return (
          <div
            className={cn(
              "font-medium",
              row.original.status === "disabled" && "opacity-50 grayscale",
            )}
          >
            {formatted}
          </div>
        );
      },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge
          variant={row.original.status === "active" ? "default" : "secondary"}
          className="capitalize"
        >
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-2">
          <EditProductCell
            product={row.original}
            setOptimistic={setOptimistic}
          />
          <DeleteProductButton
            productId={row.original.id}
            setOptimisticProducts={(id) =>
              setOptimistic({ type: "delete", payload: id })
            }
          />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={data}
        totalPages={totalPages}
        currentPage={currentPage}
      />

      <div className="flex items-center justify-between text-sm text-muted-foreground px-2">
        <span>Total Products: {totalCount}</span>
        <span>
          Page {currentPage} of {totalPages}
        </span>
      </div>
    </div>
  );
}
