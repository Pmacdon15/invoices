"use client";

import { ArrowRightLeft, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  dueDateForTerms,
  formatDueDate,
  PAYMENT_TERMS,
  PAYMENT_TERMS_LABELS,
  type PaymentTerms,
  toIsoDate,
} from "@/lib/payment-terms";
import { useConvertQuoteToInvoice } from "@/mutations/quotes";

interface ConvertQuoteButtonProps {
  quoteId: string;
  quoteLabel?: string;
  isConverted?: boolean;
  disabled?: boolean;
  compact?: boolean;
}

export function ConvertQuoteButton({
  quoteId,
  quoteLabel,
  isConverted,
  disabled,
  compact,
}: ConvertQuoteButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [terms, setTerms] = useState<PaymentTerms>("receipt");
  const [dueDate, setDueDate] = useState<string | null>(null);
  const { mutate, isPending } = useConvertQuoteToInvoice();

  if (isConverted) {
    return null;
  }

  const today = toIsoDate(new Date()) as string;

  const handleTermsChange = (value: string) => {
    const next = value as PaymentTerms;
    setTerms(next);
    setDueDate(dueDateForTerms(next, today, dueDate || today));
  };

  const handleConvert = () => {
    mutate(
      { id: quoteId, dueDate },
      {
        onSuccess: () => {
          setIsOpen(false);
        },
      },
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {compact ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Convert quote to invoice"
            title="Convert to invoice"
            disabled={disabled || isPending}
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRightLeft className="h-4 w-4" />
            )}
          </Button>
        ) : (
          <Button
            variant="default"
            className="gap-2"
            disabled={disabled || isPending}
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRightLeft className="h-4 w-4" />
            )}
            {isPending ? "Converting..." : "Convert to Invoice"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {quoteLabel
              ? `Convert ${quoteLabel} to Invoice`
              : "Convert Quote to Invoice"}
          </DialogTitle>
          <DialogDescription>
            Create a new draft invoice from this quote&apos;s customer, line
            items, tax rate, and total.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <Label htmlFor={`convert_terms_${quoteId}`}>Payment Terms</Label>
            <Select value={terms} onValueChange={handleTermsChange}>
              <SelectTrigger id={`convert_terms_${quoteId}`}>
                <SelectValue placeholder="Select payment terms" />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_TERMS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {PAYMENT_TERMS_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {terms === "custom" && (
            <div className="space-y-1.5">
              <Label htmlFor={`convert_due_date_${quoteId}`}>Due Date</Label>
              <Input
                id={`convert_due_date_${quoteId}`}
                type="date"
                aria-label="Invoice due date"
                value={dueDate ?? ""}
                onChange={(e) => setDueDate(e.target.value || null)}
              />
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {dueDate ? `Due ${formatDueDate(dueDate)}` : "Due upon receipt"}
          </p>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button type="button" onClick={handleConvert} disabled={isPending}>
            {isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Converting...
              </>
            ) : (
              "Convert to Invoice"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
