"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useTransition } from "react";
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
import { useDeleteQuote } from "@/mutations/quotes";

export default function DeleteQuoteButton({
  rowId,
  setOptimisticQuotes,
}: {
  rowId: string;
  setOptimisticQuotes: (id: string) => void;
}) {
  const { mutate: deleteQuote, isPending: isDeleting } = useDeleteQuote();
  const [isPending, startTransition] = useTransition();

  const handleAction = () => {
    startTransition(async () => {
      setOptimisticQuotes(rowId);
      deleteQuote(rowId);
    });
  };

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Delete quote"
          className="text-destructive hover:text-destructive hover:bg-destructive/10"
          disabled={isDeleting || isPending}
        >
          {isDeleting || isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="h-4 w-4" />
          )}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
          <AlertDialogDescription>
            This action cannot be undone. This will permanently delete the
            quote.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleAction}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Delete Quote
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
