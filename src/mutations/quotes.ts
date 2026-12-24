import { useMutation } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  convertQuoteToInvoiceAction,
  createQuoteAction,
  deleteQuoteAction,
  sendQuoteAction,
  updateQuoteAction,
  updateQuoteStatusAction,
} from "@/actions/quotes";
import type {
  CreateQuoteInput,
  QuoteStatus,
  UpdateQuoteInput,
} from "@/dal/types";

export const useCreateQuote = () => {
  const router = useRouter();
  return useMutation({
    mutationFn: async (input: CreateQuoteInput) => {
      const response = await createQuoteAction(input);
      if ("message" in response) {
        throw new Error(response.message);
      }

      return response.data;
    },
    onSuccess: (data) => {
      toast.success("Quote has been created");
      if (data?.id) {
        router.push(`/quotes/${data.id}` as Route);
      }
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
};

export const useUpdateQuote = () => {
  return useMutation({
    mutationFn: async (input: UpdateQuoteInput) => {
      const response = await updateQuoteAction(input);

      if ("message" in response) {
        throw new Error(response.message);
      }

      return response.data;
    },
    onSuccess: () => {
      toast.success("Quote has been updated");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
};

export const useUpdateQuoteStatus = () => {
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: QuoteStatus }) => {
      const response = await updateQuoteStatusAction(id, status);

      if ("message" in response) {
        throw new Error(response.message);
      }

      return response.data;
    },
    onSuccess: () => {
      toast.success("Quote status has been updated");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
};

export const useDeleteQuote = (options?: {
  onSuccess?: () => void;
  onError?: (error: Error) => void;
}) => {
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await deleteQuoteAction(id);

      if ("message" in response) {
        throw new Error(response.message);
      }

      return response.data;
    },
    onSuccess: () => {
      toast.success("Quote has been deleted");
      options?.onSuccess?.();
    },
    onError: (error: Error) => {
      if (options?.onError) {
        options.onError(error);
      } else {
        toast.error(error.message);
      }
    },
  });
};

export const useSendQuote = () => {
  return useMutation({
    mutationFn: async (quoteId: string) => {
      const response = await sendQuoteAction(quoteId);

      if ("message" in response) {
        throw new Error(response.message);
      }

      return response.data;
    },
    onSuccess: () => {
      toast.success("Quote sent! Status updated to Sent.");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
};

export const useConvertQuoteToInvoice = () => {
  const router = useRouter();
  return useMutation({
    mutationFn: async ({
      id,
      dueDate,
    }: {
      id: string;
      dueDate?: string | null;
    }) => {
      const response = await convertQuoteToInvoiceAction(id, dueDate);

      if ("message" in response) {
        throw new Error(response.message);
      }

      return response.data;
    },
    onSuccess: (data) => {
      toast.success("Quote converted to invoice");
      if (data?.invoice?.id) {
        router.push(`/invoices/${data.invoice.id}` as Route);
      }
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
};
