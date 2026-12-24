import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteDetails } from "@/components/quote-details";
import type { FullQuote } from "@/dal/types";
import {
  customer,
  fail,
  fullQuote,
  ok,
  page,
  product,
} from "./helpers-forms/fixtures";

const clerk = vi.hoisted(() => ({
  has: vi.fn(),
  organization: null as null | {
    name: string;
    imageUrl?: string;
    hasImage?: boolean;
  },
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ has: clerk.has }),
  useOrganization: () => ({ organization: clerk.organization }),
}));
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // biome-ignore lint/performance/noImgElement: stand-in for next/image
    <img src={src} alt={alt} />
  ),
}));
vi.mock("@/components/buttons/send-quote-button", () => ({
  SendQuoteButton: ({ currentStatus }: { currentStatus: string }) => (
    <span>Send ({currentStatus})</span>
  ),
}));
vi.mock("@/components/buttons/download-quote-pdf-button", () => ({
  DownloadQuotePDFButton: ({
    quoteId,
    quoteLabel,
  }: {
    quoteId: string;
    quoteLabel: string;
  }) => (
    <span>
      PDF {quoteId} as {quoteLabel}
    </span>
  ),
}));
vi.mock("@/components/buttons/convert-quote-button", () => ({
  ConvertQuoteButton: ({ quoteLabel }: { quoteLabel?: string }) => (
    <span>Convert {quoteLabel}</span>
  ),
}));
vi.mock("@/components/edit-quote-dialog", () => ({
  EditQuoteDialog: () => <span>Edit dialog</span>,
}));
vi.mock("@/components/quote-status-updater", () => ({
  QuoteStatusUpdater: ({ currentStatus }: { currentStatus: string }) => (
    <span>Status {currentStatus}</span>
  ),
}));

async function renderDetails(quotePromise: Promise<unknown>) {
  await act(async () => {
    render(
      <Suspense>
        <QuoteDetails
          quotePromise={quotePromise as Promise<never>}
          customersPromise={ok(page([customer()]))}
          productsPromise={ok(page([product()]))}
        />
      </Suspense>,
    );
  });
}

beforeEach(() => {
  clerk.has.mockReturnValue(false);
  clerk.organization = null;
});

describe("QuoteDetails", () => {
  it("shows the load error", async () => {
    await renderDetails(fail("Not your quote"));
    expect(await screen.findByText("Not your quote")).toBeInTheDocument();
  });

  it("says the quote wasn't found when there is no data", async () => {
    await renderDetails(Promise.resolve({ data: null, error: null }));
    expect(await screen.findByText("Quote not found")).toBeInTheDocument();
  });

  it("shows the quote without tax lines, notes, or send button", async () => {
    const q = fullQuote({ total: 200, status: "sent" });
    await renderDetails(ok(q));

    expect(
      await screen.findByText(`ID: ${q.id}`, { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByText("billing@acme.com")).toBeInTheDocument();
    expect(screen.getByText("Edit dialog")).toBeInTheDocument();
    expect(
      screen.getByText(`PDF ${q.id} as #${q.id.slice(0, 8)}`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Convert #${q.id.slice(0, 8)}`),
    ).toBeInTheDocument();
    expect(screen.getByText("Status sent")).toBeInTheDocument();
    expect(screen.getAllByText("Jan 15, 2026")).toHaveLength(2);
    expect(screen.getByText("No expiry")).toBeInTheDocument();
    expect(screen.queryByText(/^Send/)).not.toBeInTheDocument();
    expect(screen.queryByText("Subtotal")).not.toBeInTheDocument();
    expect(screen.queryByText("Notes & Terms")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getAllByText("Consulting")).toHaveLength(2);
    expect(screen.getAllByText("$200.00").length).toBeGreaterThanOrEqual(4);
    expect(clerk.has).toHaveBeenCalledWith({ feature: "send_email" });
  });

  it("shows the quote number, valid_until date, and notes card", async () => {
    const q = fullQuote({
      quote_number: 42,
      quote_prefix: "QUO",
      valid_until: "2026-02-14",
      notes: "50% deposit due upon acceptance.",
    });
    await renderDetails(ok(q));
    expect(
      await screen.findByRole("heading", { name: "Quote QUO-0042" }),
    ).toBeInTheDocument();
    expect(screen.getByText(`PDF ${q.id} as QUO-0042`)).toBeInTheDocument();
    expect(screen.getByText("Feb 14, 2026")).toBeInTheDocument();
    expect(screen.getByText("Notes & Terms")).toBeInTheDocument();
    expect(
      screen.getByText("50% deposit due upon acceptance."),
    ).toBeInTheDocument();
  });

  it("flags an expired quote next to its status", async () => {
    await renderDetails(
      ok(
        fullQuote({ status: "sent", valid_until: "2026-01-30", expired: true }),
      ),
    );
    expect(await screen.findByTestId("expired-badge")).toHaveTextContent(
      "Expired",
    );
    expect(screen.getByText("Status sent")).toBeInTheDocument();
  });

  it("shows no expired badge when quote is not expired", async () => {
    await renderDetails(ok(fullQuote({ status: "accepted", expired: true })));
    expect(await screen.findByText("Status accepted")).toBeInTheDocument();
    expect(screen.queryByTestId("expired-badge")).not.toBeInTheDocument();
  });

  it("shows converted banner with View Invoice link and hides edit/send/convert actions", async () => {
    clerk.has.mockReturnValue(true);
    await renderDetails(
      ok(
        fullQuote({
          status: "converted",
          converted_invoice_id: "inv-converted-1",
          converted_at: "2026-02-01T12:00:00.000Z",
        }),
      ),
    );
    expect(await screen.findByTestId("converted-banner")).toHaveTextContent(
      "This quote has been converted to an invoice on Feb 1, 2026.",
    );
    expect(screen.getByRole("link", { name: "View Invoice" })).toHaveAttribute(
      "href",
      "/invoices/inv-converted-1",
    );
    expect(screen.queryByText("Edit dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Send/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Convert/)).not.toBeInTheDocument();
  });

  it("shows converted banner cleanly even without converted_at timestamp", async () => {
    await renderDetails(
      ok(
        fullQuote({
          status: "converted",
          converted_invoice_id: "inv-converted-2",
          converted_at: null,
        }),
      ),
    );
    expect(await screen.findByTestId("converted-banner")).toHaveTextContent(
      "This quote has been converted to an invoice.",
    );
  });

  it("adds tax lines, the send button and the org logo when available", async () => {
    clerk.has.mockReturnValue(true);
    clerk.organization = {
      name: "My Shop",
      imageUrl: "https://img.clerk.com/logo.png",
      hasImage: true,
    };
    const q: FullQuote = fullQuote({ tax_rate: 10, total: 220 });
    await renderDetails(ok(q));

    expect(await screen.findByText("Send (draft)")).toBeInTheDocument();
    expect(screen.getByText("My Shop")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Organization Logo" }),
    ).toHaveAttribute("src", "https://img.clerk.com/logo.png");
    expect(screen.getAllByText("Tax (10%)")).toHaveLength(2);
    expect(screen.getAllByText("Subtotal")).toHaveLength(2);
    expect(screen.getAllByText("$20.00")).toHaveLength(2);
    expect(screen.getAllByText("$220.00").length).toBeGreaterThanOrEqual(3);
  });

  it("hides the logo when the organization only has a default image", async () => {
    clerk.organization = {
      name: "My Shop",
      imageUrl: "https://img.clerk.com/default.png",
      hasImage: false,
    };
    await renderDetails(ok(fullQuote()));
    expect(await screen.findByText("My Shop")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows customer phone and address, one-off items, and manual total", async () => {
    const base = fullQuote();
    await renderDetails(
      ok(
        fullQuote({
          total: 150,
          total_override: 150,
          customer: customer({
            phone: "403-555-0100",
            address_line1: "1 Main St",
            city: "Calgary",
            region: "AB",
            postal_code: "T2P 1J9",
            country: "Canada",
          }),
          items: [
            ...base.items,
            {
              ...base.items[0],
              id: "item-2",
              product_id: null,
              description: "Site survey",
              product: null,
            },
          ],
        }),
      ),
    );
    expect(await screen.findByText("403-555-0100")).toBeInTheDocument();
    expect(screen.getByText("1 Main St")).toBeInTheDocument();
    expect(screen.getByText("Calgary, AB T2P 1J9")).toBeInTheDocument();
    expect(screen.getByText("Canada")).toBeInTheDocument();
    expect(screen.getAllByText("Site survey")).toHaveLength(2);
    expect(screen.getByText("One-off")).toBeInTheDocument();
    expect(screen.getByText("One-off item")).toBeInTheDocument();
    expect(
      screen.getByText("Manual total (line items and tax not used)"),
    ).toBeInTheDocument();
  });
});
