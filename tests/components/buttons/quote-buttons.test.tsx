import "../helpers-forms/dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send, del, convert, html2canvas, pdf, jsPDF } = vi.hoisted(() => {
  const pdf = {
    internal: { pageSize: { getWidth: () => 600 } },
    addImage: vi.fn(),
    save: vi.fn(),
  };
  return {
    send: { mutate: vi.fn(), isPending: false },
    del: { mutate: vi.fn(), isPending: false },
    convert: { mutate: vi.fn(), isPending: false },
    html2canvas: vi.fn(),
    pdf,
    jsPDF: vi.fn(function JsPdf() {
      return pdf;
    }),
  };
});

vi.mock("@/mutations/quotes", () => ({
  useSendQuote: () => send,
  useDeleteQuote: () => del,
  useConvertQuoteToInvoice: () => convert,
}));
vi.mock("html2canvas-pro", () => ({ default: html2canvas }));
vi.mock("jspdf", () => ({ default: jsPDF }));

import { ConvertQuoteButton } from "@/components/buttons/convert-quote-button";
import DeleteQuoteButton from "@/components/buttons/delete-quote-button";
import { DownloadQuotePDFButton } from "@/components/buttons/download-quote-pdf-button";
import { SendQuoteButton } from "@/components/buttons/send-quote-button";
import { addDays, toIsoDate } from "@/lib/payment-terms";

const canvas = { width: 300, height: 450, toDataURL: () => "data:png" };

function quoteContent() {
  const el = document.createElement("div");
  el.id = "quote-content";
  el.innerHTML =
    '<p style="color: oklch(0.5 0.1 200)">Total</p><span style="color: red">ok</span>';
  document.body.appendChild(el);
  return el;
}

function clonedDocument(withContent = true) {
  const doc = document.implementation.createHTMLDocument("clone");
  const style = doc.createElement("style");
  style.innerHTML = ":root { --x: oklch(1 0 0); --y: lab(50 1 1); }";
  doc.head.appendChild(style);
  if (withContent) {
    const el = doc.createElement("div");
    el.id = "quote-content";
    el.innerHTML =
      '<p style="color: oklch(0.5 0.1 200)">Total</p><span style="color: red">ok</span>';
    doc.body.appendChild(el);
  }
  return doc;
}

beforeEach(() => {
  send.mutate.mockReset();
  send.isPending = false;
  del.mutate.mockReset();
  del.isPending = false;
  convert.mutate.mockReset();
  convert.isPending = false;
  html2canvas.mockReset();
  pdf.addImage.mockReset();
  pdf.save.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  document.getElementById("quote-content")?.remove();
});

describe("SendQuoteButton", () => {
  it("confirms and sends a draft quote with customer email", async () => {
    const user = userEvent.setup();
    render(
      <SendQuoteButton
        quoteId="quo-1"
        currentStatus="draft"
        customerEmail="client@acme.com"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Send Quote" }));
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName(
      "Send quote to customer?",
    );
    expect(screen.getByText(/client@acme.com/)).toBeInTheDocument();
    expect(send.mutate).not.toHaveBeenCalled();

    const confirmButtons = screen.getAllByRole("button", {
      name: "Send Quote",
    });
    await user.click(confirmButtons[confirmButtons.length - 1]);
    expect(send.mutate).toHaveBeenCalledWith("quo-1");
  });

  it("shows generic description when customer email is omitted and cancels cleanly", async () => {
    const user = userEvent.setup();
    render(<SendQuoteButton quoteId="quo-1" currentStatus="draft" />);
    await user.click(screen.getByRole("button", { name: "Send Quote" }));
    expect(
      screen.getByText(
        "This will email the quote and PDF attachment to the customer and update its status to Sent.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(send.mutate).not.toHaveBeenCalled();
  });

  it.each([
    ["sent", "Sent"],
    ["accepted", "Accepted"],
    ["declined", "Declined"],
    ["converted", "Converted"],
  ] as const)("renders disabled outline button for %s status", (status, label) => {
    render(<SendQuoteButton quoteId="quo-1" currentStatus={status} />);
    const button = screen.getByRole("button", { name: label });
    expect(button).toBeDisabled();
    expect(button).toHaveClass("border");
  });

  it("shows progress while sending", () => {
    send.isPending = true;
    render(<SendQuoteButton quoteId="quo-1" currentStatus="draft" />);
    const button = screen.getByRole("button", { name: "Sending..." });
    expect(button).toBeDisabled();
    expect(button.querySelector(".animate-spin")).toBeTruthy();
  });
});

describe("DeleteQuoteButton", () => {
  it("asks for confirmation, deletes optimistically, and cancels cleanly", async () => {
    const user = userEvent.setup();
    const setOptimistic = vi.fn();
    render(
      <DeleteQuoteButton rowId="quo-1" setOptimisticQuotes={setOptimistic} />,
    );
    const trigger = screen.getByRole("button", { name: "Delete quote" });
    await user.click(trigger);
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName(
      "Are you absolutely sure?",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(del.mutate).not.toHaveBeenCalled();

    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Delete Quote" }));
    await waitFor(() => expect(del.mutate).toHaveBeenCalledWith("quo-1"));
    expect(setOptimistic).toHaveBeenCalledWith("quo-1");
  });

  it("shows a spinner and disables button while deleting", () => {
    del.isPending = true;
    render(<DeleteQuoteButton rowId="quo-1" setOptimisticQuotes={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Delete quote" });
    expect(button).toBeDisabled();
    expect(button.querySelector(".animate-spin")).toBeTruthy();
  });
});

describe("ConvertQuoteButton", () => {
  it("returns null when already converted", () => {
    const { container } = render(
      <ConvertQuoteButton quoteId="quo-1" isConverted />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("opens dialog, lets user pick payment terms or custom date, and converts", async () => {
    const user = userEvent.setup();
    const today = toIsoDate(new Date()) as string;
    convert.mutate.mockImplementation(
      (_args: unknown, opts?: { onSuccess?: () => void }) => {
        opts?.onSuccess?.();
      },
    );

    render(<ConvertQuoteButton quoteId="quo-1" quoteLabel="QUO-0001" />);
    await user.click(
      screen.getByRole("button", { name: "Convert to Invoice" }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Convert QUO-0001 to Invoice",
    );
    expect(
      screen.getByText("Due upon receipt", { selector: "p" }),
    ).toBeInTheDocument();

    // Pick Net 30
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Net 30" }));

    // Pick Custom date and change/clear it
    await user.click(screen.getByRole("combobox"));
    await user.click(
      await screen.findByRole("option", { name: "Custom date" }),
    );
    const dateInput = screen.getByLabelText("Invoice due date");
    expect(dateInput).toHaveValue(addDays(today, 30));
    fireEvent.change(dateInput, { target: { value: "" } });
    expect(
      screen.getByText("Due upon receipt", { selector: "p" }),
    ).toBeInTheDocument();
    fireEvent.change(dateInput, { target: { value: "2026-08-15" } });
    expect(screen.getByText("Due Aug 15, 2026")).toBeInTheDocument();

    // Switch back to Due upon receipt then Custom when dueDate is null
    await user.click(screen.getByRole("combobox"));
    await user.click(
      await screen.findByRole("option", { name: "Due upon receipt" }),
    );
    await user.click(screen.getByRole("combobox"));
    await user.click(
      await screen.findByRole("option", { name: "Custom date" }),
    );
    expect(screen.getByLabelText("Invoice due date")).toHaveValue(today);

    // Cancel closes dialog
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Reopen and submit
    await user.click(
      screen.getByRole("button", { name: "Convert to Invoice" }),
    );
    const submitBtns = screen.getAllByRole("button", {
      name: "Convert to Invoice",
    });
    await user.click(submitBtns[submitBtns.length - 1]);
    expect(convert.mutate).toHaveBeenCalledWith(
      { id: "quo-1", dueDate: today },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders compact icon trigger and fallback title without label", async () => {
    const user = userEvent.setup();
    render(<ConvertQuoteButton quoteId="quo-2" compact />);
    await user.click(
      screen.getByRole("button", { name: "Convert quote to invoice" }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Convert Quote to Invoice",
    );
  });

  it("shows pending state for both default and compact variants", () => {
    convert.isPending = true;
    const { rerender } = render(<ConvertQuoteButton quoteId="quo-1" />);
    const btn = screen.getByRole("button", { name: "Converting..." });
    expect(btn).toBeDisabled();
    expect(btn.querySelector(".animate-spin")).toBeTruthy();

    rerender(<ConvertQuoteButton quoteId="quo-1" compact />);
    const compactBtn = screen.getByRole("button", {
      name: "Convert quote to invoice",
    });
    expect(compactBtn).toBeDisabled();
    expect(compactBtn.querySelector(".animate-spin")).toBeTruthy();
  });

  it("shows pending state inside open dialog when conversion is in flight", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ConvertQuoteButton quoteId="quo-1" />);
    await user.click(
      screen.getByRole("button", { name: "Convert to Invoice" }),
    );
    convert.isPending = true;
    rerender(<ConvertQuoteButton quoteId="quo-1" />);
    const convertingButtons = screen.getAllByRole("button", {
      name: "Converting...",
    });
    expect(convertingButtons.length).toBeGreaterThanOrEqual(1);
    for (const b of convertingButtons) {
      expect(b).toBeDisabled();
    }
  });
});

describe("DownloadQuotePDFButton", () => {
  it("renders the quote to a PDF named after the quote id and handles clone styles", async () => {
    const el = quoteContent();
    let onclone: ((doc: Document) => void) | undefined;
    html2canvas.mockImplementation(async (_el, opts) => {
      onclone = opts.onclone;
      return canvas;
    });

    render(<DownloadQuotePDFButton quoteId="1234567890abcdef" />);
    await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));

    await waitFor(() =>
      expect(pdf.save).toHaveBeenCalledWith("quote-12345678.pdf"),
    );
    expect(html2canvas).toHaveBeenCalledWith(
      el,
      expect.objectContaining({ scale: 3, backgroundColor: "#ffffff" }),
    );
    expect(jsPDF).toHaveBeenCalledWith({
      orientation: "portrait",
      unit: "pt",
      format: "a4",
    });
    expect(pdf.addImage).toHaveBeenCalledWith(
      "data:png",
      "PNG",
      0,
      0,
      600,
      900,
    );

    const doc = clonedDocument();
    onclone?.(doc);
    const styles = Array.from(doc.getElementsByTagName("style"));
    expect(styles[0].innerHTML).not.toMatch(/oklch|lab\(/);
    expect(styles[1].innerHTML).toContain("--background: #ffffff !important;");
    const content = doc.getElementById("quote-content") as HTMLElement;
    expect(content.style.width).toBe("960px");
    const p = content.querySelector("p") as HTMLElement;
    expect(p.getAttribute("style")).not.toContain("oklch");
    expect(content.querySelector("span")?.getAttribute("style")).toContain(
      "red",
    );
  });

  it.each([
    ["QUO-0042", "quote-QUO-0042.pdf"],
    ["#12345678", "quote-12345678.pdf"],
  ])("names the PDF after the quote label %s", async (label, filename) => {
    quoteContent();
    html2canvas.mockResolvedValue(canvas);
    render(
      <DownloadQuotePDFButton quoteId="1234567890abcdef" quoteLabel={label} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(pdf.save).toHaveBeenCalledWith(filename));
  });

  it("handles a clone missing #quote-content gracefully", async () => {
    quoteContent();
    let onclone: ((doc: Document) => void) | undefined;
    html2canvas.mockImplementation(async (_el, opts) => {
      onclone = opts.onclone;
      return canvas;
    });
    render(<DownloadQuotePDFButton quoteId="abc" />);
    await userEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(pdf.save).toHaveBeenCalled());
    const doc = clonedDocument(false);
    onclone?.(doc);
    expect(doc.body.style.width).toBe("");
  });

  it("shows progress while generating", async () => {
    quoteContent();
    let finish: (c: unknown) => void = () => {};
    html2canvas.mockReturnValue(
      new Promise((r) => {
        finish = r;
      }),
    );
    render(<DownloadQuotePDFButton quoteId="abc" />);
    await userEvent.click(screen.getByRole("button"));
    expect(
      screen.getByRole("button", { name: "Generating..." }),
    ).toBeDisabled();
    finish(canvas);
    expect(
      await screen.findByRole("button", { name: "Download PDF" }),
    ).toBeEnabled();
  });

  it("logs and stops when #quote-content is missing", async () => {
    render(<DownloadQuotePDFButton quoteId="abc" />);
    await userEvent.click(screen.getByRole("button"));
    expect(console.error).toHaveBeenCalledWith("Quote content not found");
    expect(html2canvas).not.toHaveBeenCalled();
  });

  it("alerts the user when generation fails", async () => {
    quoteContent();
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    html2canvas.mockRejectedValue(new Error("boom"));
    render(<DownloadQuotePDFButton quoteId="abc" />);
    await userEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Failed to generate PDF. Please try again.",
      ),
    );
    expect(console.error).toHaveBeenCalledWith(
      "PDF Generation Error:",
      expect.any(Error),
    );
  });
});
