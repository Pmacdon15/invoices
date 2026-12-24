"use client";

import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { QuoteStatus } from "@/dal/types";
import { useUpdateQuoteStatus } from "@/mutations/quotes";

export function QuoteStatusUpdater({
  quoteId,
  currentStatus,
}: {
  quoteId: string;
  currentStatus: QuoteStatus;
}) {
  const { mutate, isPending } = useUpdateQuoteStatus();

  if (currentStatus === "converted") {
    return (
      <Badge variant="default" className="capitalize">
        Converted
      </Badge>
    );
  }

  const handleStatusChange = (
    newStatus: "draft" | "sent" | "accepted" | "declined",
  ) => {
    mutate({ id: quoteId, status: newStatus });
  };

  return (
    <Select
      value={currentStatus}
      onValueChange={handleStatusChange}
      disabled={isPending}
    >
      <SelectTrigger
        aria-label="Quote status"
        className="w-[130px] h-8 text-xs font-medium capitalize"
      >
        <SelectValue placeholder="Status" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="draft">Draft</SelectItem>
        <SelectItem value="sent">Sent</SelectItem>
        <SelectItem value="accepted">Accepted</SelectItem>
        <SelectItem value="declined">Declined</SelectItem>
      </SelectContent>
    </Select>
  );
}
