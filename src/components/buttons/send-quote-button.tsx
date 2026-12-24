"use client";

import { Loader2, Send } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { QuoteStatus } from "@/dal/types";
import { useSendQuote } from "@/mutations/quotes";

interface SendQuoteButtonProps {
  quoteId: string;
  currentStatus: QuoteStatus;
  customerEmail?: string;
}

const DISABLED_STATUS_LABELS: Partial<Record<QuoteStatus, string>> = {
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
  converted: "Converted",
};

export function SendQuoteButton({
  quoteId,
  currentStatus,
  customerEmail,
}: SendQuoteButtonProps) {
  const { mutate, isPending } = useSendQuote();

  const disabledLabel = DISABLED_STATUS_LABELS[currentStatus];
  const isDisabledStatus = Boolean(disabledLabel);

  if (isDisabledStatus) {
    return (
      <Button disabled variant="outline" className="gap-2">
        <Send className="h-4 w-4" />
        {disabledLabel}
      </Button>
    );
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button disabled={isPending} variant="default" className="gap-2">
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          {isPending ? "Sending..." : "Send Quote"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Send quote to customer?</AlertDialogTitle>
          <AlertDialogDescription>
            {customerEmail
              ? `This will email the quote and PDF attachment to ${customerEmail} and update its status to Sent.`
              : "This will email the quote and PDF attachment to the customer and update its status to Sent."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => mutate(quoteId)}>
            Send Quote
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
