import type { UseMutationResult } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createWrapper } from "../helpers-forms/query";

const { actions, toast, push } = vi.hoisted(() => ({
  actions: {
    createQuoteAction: vi.fn(),
    updateQuoteAction: vi.fn(),
    updateQuoteStatusAction: vi.fn(),
    deleteQuoteAction: vi.fn(),
    sendQuoteAction: vi.fn(),
    convertQuoteToInvoiceAction: vi.fn(),
  },
  toast: { success: vi.fn(), error: vi.fn() },
  push: vi.fn(),
}));
vi.mock("@/actions/quotes", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import {
  useConvertQuoteToInvoice,
  useCreateQuote,
  useDeleteQuote,
  useSendQuote,
  useUpdateQuote,
  useUpdateQuoteStatus,
} from "@/mutations/quotes";

const cases = [
  {
    name: "useCreateQuote",
    hook: () => useCreateQuote(),
    action: actions.createQuoteAction,
    input: { customer_id: "c", items: [] },
    args: [{ customer_id: "c", items: [] }],
    responseData: { id: "quo-1" },
    success: "Quote has been created",
  },
  {
    name: "useUpdateQuote",
    hook: () => useUpdateQuote(),
    action: actions.updateQuoteAction,
    input: { id: "quo-1", items: [] },
    args: [{ id: "quo-1", items: [] }],
    responseData: { id: "quo-1" },
    success: "Quote has been updated",
  },
  {
    name: "useUpdateQuoteStatus",
    hook: () => useUpdateQuoteStatus(),
    action: actions.updateQuoteStatusAction,
    input: { id: "quo-1", status: "accepted" },
    args: ["quo-1", "accepted"],
    responseData: { id: "quo-1" },
    success: "Quote status has been updated",
  },
  {
    name: "useDeleteQuote",
    hook: () => useDeleteQuote(),
    action: actions.deleteQuoteAction,
    input: "quo-1",
    args: ["quo-1"],
    responseData: { id: "quo-1" },
    success: "Quote has been deleted",
  },
  {
    name: "useSendQuote",
    hook: () => useSendQuote(),
    action: actions.sendQuoteAction,
    input: "quo-1",
    args: ["quo-1"],
    responseData: { id: "quo-1" },
    success: "Quote sent! Status updated to Sent.",
  },
  {
    name: "useConvertQuoteToInvoice",
    hook: () => useConvertQuoteToInvoice(),
    action: actions.convertQuoteToInvoiceAction,
    input: { id: "quo-1", dueDate: "2026-12-31" },
    args: ["quo-1", "2026-12-31"],
    responseData: { quote: { id: "quo-1" }, invoice: { id: "inv-1" } },
    success: "Quote converted to invoice",
  },
] as const;

describe.each(cases)("$name", ({
  hook,
  action,
  input,
  args,
  responseData,
  success,
}) => {
  beforeEach(() => action.mockReset());

  it("calls the action and toasts success", async () => {
    action.mockResolvedValue({ data: responseData });
    const { result } = renderHook(
      hook as () => UseMutationResult<unknown, Error, unknown>,
      {
        wrapper: createWrapper(),
      },
    );

    // biome-ignore lint/suspicious/noExplicitAny: inputs differ per hook
    await act(() => result.current.mutateAsync(input as any));

    expect(action).toHaveBeenCalledWith(...args);
    await waitFor(() => expect(result.current.data).toEqual(responseData));
    expect(toast.success).toHaveBeenCalledWith(success);
  });

  it("toasts the action's message on failure", async () => {
    action.mockResolvedValue({ message: "Broken" });
    const { result } = renderHook(
      hook as () => UseMutationResult<unknown, Error, unknown>,
      {
        wrapper: createWrapper(),
      },
    );

    // biome-ignore lint/suspicious/noExplicitAny: inputs differ per hook
    act(() => result.current.mutate(input as any));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Broken");
  });
});

describe("useCreateQuote navigation", () => {
  beforeEach(() => actions.createQuoteAction.mockReset());

  it("opens the new quote", async () => {
    actions.createQuoteAction.mockResolvedValue({ data: { id: "quo-9" } });
    const { result } = renderHook(() => useCreateQuote(), {
      wrapper: createWrapper(),
    });
    // biome-ignore lint/suspicious/noExplicitAny: minimal input
    await act(() => result.current.mutateAsync({} as any));
    expect(push).toHaveBeenCalledWith("/quotes/quo-9");
  });

  it("stays put when the created quote has no id", async () => {
    actions.createQuoteAction.mockResolvedValue({ data: undefined });
    const { result } = renderHook(() => useCreateQuote(), {
      wrapper: createWrapper(),
    });
    // biome-ignore lint/suspicious/noExplicitAny: minimal input
    await act(() => result.current.mutateAsync({} as any));
    expect(push).not.toHaveBeenCalled();
  });
});

describe("useConvertQuoteToInvoice navigation", () => {
  beforeEach(() => actions.convertQuoteToInvoiceAction.mockReset());

  it("opens the newly created invoice", async () => {
    actions.convertQuoteToInvoiceAction.mockResolvedValue({
      data: { quote: { id: "quo-1" }, invoice: { id: "inv-9" } },
    });
    const { result } = renderHook(() => useConvertQuoteToInvoice(), {
      wrapper: createWrapper(),
    });
    await act(() => result.current.mutateAsync({ id: "quo-1" }));
    expect(push).toHaveBeenCalledWith("/invoices/inv-9");
  });

  it("stays put when the converted response has no invoice id", async () => {
    actions.convertQuoteToInvoiceAction.mockResolvedValue({ data: undefined });
    const { result } = renderHook(() => useConvertQuoteToInvoice(), {
      wrapper: createWrapper(),
    });
    await act(() => result.current.mutateAsync({ id: "quo-1" }));
    expect(push).not.toHaveBeenCalled();
  });
});

describe("useDeleteQuote callbacks", () => {
  beforeEach(() => actions.deleteQuoteAction.mockReset());

  it("calls onSuccess after deleting", async () => {
    actions.deleteQuoteAction.mockResolvedValue({ data: { id: "q" } });
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteQuote({ onSuccess }), {
      wrapper: createWrapper(),
    });
    await act(() => result.current.mutateAsync("q"));
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it("hands the error to onError instead of toasting", async () => {
    actions.deleteQuoteAction.mockResolvedValue({ message: "Locked" });
    const onError = vi.fn();
    const { result } = renderHook(() => useDeleteQuote({ onError }), {
      wrapper: createWrapper(),
    });
    act(() => result.current.mutate("q"));
    await waitFor(() => expect(onError).toHaveBeenCalledOnce());
    expect(onError.mock.calls[0][0].message).toBe("Locked");
    expect(toast.error).not.toHaveBeenCalled();
  });
});
