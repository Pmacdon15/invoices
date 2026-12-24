import "../helpers-forms/dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InvoiceForm } from "@/components/forms/invoice-form";
import type { Customer, PaginatedValue, Product, Result } from "@/dal/types";
import {
  customer,
  fail,
  fullInvoice,
  ORG,
  ok,
  page,
  product,
} from "../helpers-forms/fixtures";

const inlineCustomer = customer({
  id: "99999999-9999-4999-8999-999999999999",
  name: "Inline Client",
});
const inlineProduct = product({
  id: "88888888-8888-4888-8888-888888888888",
  name: "Inline Service",
  price: 75,
});

const m = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  creating: false,
  updating: false,
  orgId: "org_1" as string | null,
}));
vi.mock("@/mutations/invoices", () => ({
  useCreateInvoice: () => ({ mutate: m.create, isPending: m.creating }),
  useUpdateInvoice: () => ({ mutate: m.update, isPending: m.updating }),
}));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ orgId: m.orgId }) }));
vi.mock("@/components/create-customer-dialog", () => ({
  CreateCustomerDialog: ({
    orgId,
    triggerLabel,
    onCreated,
  }: {
    orgId: string;
    triggerLabel?: string;
    onCreated?: (c: Customer) => void;
  }) => (
    <button type="button" onClick={() => onCreated?.(inlineCustomer)}>
      {triggerLabel ?? "Add Customer"} for {orgId}
    </button>
  ),
}));
vi.mock("@/components/create-product-dialog", () => ({
  CreateProductDialog: ({
    orgId,
    triggerLabel,
    onCreated,
  }: {
    orgId: string;
    triggerLabel?: string;
    onCreated?: (p: Product) => void;
  }) => (
    <button type="button" onClick={() => onCreated?.(inlineProduct)}>
      {triggerLabel ?? "Add Product"} for {orgId}
    </button>
  ),
}));

const acme = customer();
const globex = customer({
  id: "55555555-5555-4555-8555-555555555555",
  name: "Globex",
});
const consulting = product();
const design = product({
  id: "66666666-6666-4666-8666-666666666666",
  name: "Design",
  price: 40,
});

type Props = Partial<Parameters<typeof InvoiceForm>[0]>;

async function renderForm(props: Props = {}) {
  const customersPromise: Promise<Result<PaginatedValue<Customer>>> =
    props.customersPromise ?? ok(page([acme, globex]));
  const productsPromise: Promise<Result<PaginatedValue<Product>>> =
    props.productsPromise ?? ok(page([consulting, design]));
  await act(async () => {
    render(
      <Suspense fallback={<p>loading</p>}>
        <InvoiceForm
          {...props}
          customersPromise={customersPromise}
          productsPromise={productsPromise}
        />
      </Suspense>,
    );
  });
  await screen.findByText("Line Items");
}

const grandTotal = () =>
  screen.getByText("Grand Total").nextElementSibling?.textContent;

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  trigger: HTMLElement,
  option: string,
) {
  await user.click(trigger);
  await user.click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
  m.creating = false;
  m.updating = false;
  m.orgId = ORG;
});

describe("InvoiceForm", () => {
  it("renders the create card with one empty line item", async () => {
    await renderForm();
    expect(
      screen.getByRole("heading", { name: "Create New Invoice" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Generate a new invoice by selecting a customer and adding products.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(2); // header + 1 item
    expect(grandTotal()).toBe("$0.00");
    expect(screen.queryByText(/^Tax \(/)).not.toBeInTheDocument();
    // A lone line item can't be removed.
    expect(
      screen.getByRole("button", { name: "Remove line item" }),
    ).toBeDisabled();
  });

  it("shows the products error instead of the form", async () => {
    await act(async () => {
      render(
        <Suspense>
          <InvoiceForm
            customersPromise={ok(page([acme]))}
            productsPromise={fail("Could not load products")}
          />
        </Suspense>,
      );
    });
    expect(
      await screen.findByText("Could not load products"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Line Items")).not.toBeInTheDocument();
  });

  it("blocks submit and lists the first problem when nothing is chosen", async () => {
    const user = userEvent.setup();
    await renderForm({ isModal: true });
    expect(
      screen.queryByRole("heading", { name: "Create New Invoice" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Create Invoice" }));

    expect(
      await screen.findByText("Please fix the following issues:"),
    ).toBeInTheDocument();
    expect(screen.getByText("Please select a customer")).toBeInTheDocument();
    expect(m.create).not.toHaveBeenCalled();
  });

  it("fills the price from the product, totals lines with tax, and creates", async () => {
    const user = userEvent.setup();
    await renderForm();
    const [customerSelect, statusSelect, , productSelect] =
      screen.getAllByRole("combobox");

    await choose(user, customerSelect, "Globex");
    await choose(user, statusSelect, "Sent");
    await choose(user, productSelect, "Consulting");

    const row = () => screen.getAllByRole("row")[1];
    const [qty, price] = within(row()).getAllByRole("spinbutton");
    expect(price).toHaveValue(100);
    await user.clear(qty);
    await user.type(qty, "3");
    expect(within(row()).getByText("$300.00")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Tax Rate (%)"), "10");
    expect(screen.getByText("Tax (10%):")).toBeInTheDocument();
    expect(screen.getByText("$30.00")).toBeInTheDocument();
    expect(grandTotal()).toBe("$330.00");

    await user.click(screen.getByRole("button", { name: "Create Invoice" }));

    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        customer_id: globex.id,
        status: "sent",
        tax_rate: 10,
        total_override: null,
        due_date: null,
        items: [{ product_id: consulting.id, quantity: 3, unit_price: 100 }],
      }),
    );
    expect(m.update).not.toHaveBeenCalled();
  });

  it("adds and removes catalog and custom line items", async () => {
    const user = userEvent.setup();
    await renderForm();
    await user.click(screen.getByRole("button", { name: /Add Item/ }));
    expect(screen.getAllByRole("row")).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: /Custom Item/ }));
    expect(screen.getAllByRole("row")).toHaveLength(4);
    expect(screen.getByLabelText("Item description")).toBeInTheDocument();

    const removeButtons = screen.getAllByRole("button", {
      name: "Remove line item",
    });
    for (const button of removeButtons) expect(button).toBeEnabled();

    await user.click(removeButtons[1]);
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("treats a cleared number as zero", async () => {
    const user = userEvent.setup();
    await renderForm();
    const row = screen.getAllByRole("row")[1];
    const [qty, price] = within(row).getAllByRole("spinbutton");
    const tax = screen.getByLabelText("Tax Rate (%)");

    await user.type(price, "5");
    await user.clear(qty);
    expect(qty).toHaveValue(null);
    await user.tab();
    expect(qty).toHaveValue(null);
    await user.clear(price);
    await user.tab();
    expect(price).toHaveValue(null);

    await user.type(tax, "5");
    await user.clear(tax);
    expect(tax).toHaveValue(null);
    expect(grandTotal()).toBe("$0.00");

    // Blur on a filled-in value keeps it.
    await user.type(qty, "2");
    await user.tab();
    expect(qty).toHaveValue(2);
  });

  it("guides zero-client and zero-product users, supports inline creation with auto-select, and allows custom items", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    await renderForm({
      customersPromise: ok(page<Customer>([])),
      productsPromise: ok(page<Product>([])),
      onOptimistic,
    });

    // Guided zero-customer card + zero-product banner + custom item row ready immediately.
    expect(
      screen.getByText(
        "No customers yet — add your first customer right here to keep going.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No saved products yet — add a product to your catalog or use a custom one-off item.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Item description")).toBeInTheDocument();

    // Add first customer inline -> appears immediately and is auto-selected.
    await user.click(
      screen.getByRole("button", { name: `Add Customer for ${ORG}` }),
    );
    expect(
      screen.queryByText(
        "No customers yet — add your first customer right here to keep going.",
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Customer" }),
    ).toHaveTextContent("Inline Client");

    // Inline "+ New" button stays available next to the select and deduplicates cleanly.
    await user.click(screen.getByRole("button", { name: `New for ${ORG}` }));
    expect(
      screen.getByRole("combobox", { name: "Customer" }),
    ).toHaveTextContent("Inline Client");

    // Add first product inline -> replaces the empty first row and fills its price.
    await user.click(
      screen.getByRole("button", { name: `New Product for ${ORG}` }),
    );
    expect(
      screen.queryByText(
        "No saved products yet — add a product to your catalog or use a custom one-off item.",
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Unit price")).toHaveValue(75);
    expect(grandTotal()).toBe("$75.00");

    // Adding a second product inline when no rows are empty appends a new row.
    await user.click(
      screen.getByRole("button", { name: `New Product for ${ORG}` }),
    );
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(grandTotal()).toBe("$150.00");

    // Adding an empty custom row and then creating a product fills that empty row without disturbing earlier rows.
    await user.click(screen.getByRole("button", { name: /Custom Item/ }));
    expect(screen.getAllByRole("row")).toHaveLength(4);
    await user.click(
      screen.getByRole("button", { name: `New Product for ${ORG}` }),
    );
    expect(screen.getAllByRole("row")).toHaveLength(4);
    expect(grandTotal()).toBe("$225.00");

    await user.click(screen.getByRole("button", { name: "Create Invoice" }));
    await waitFor(() => expect(onOptimistic).toHaveBeenCalledOnce());
    expect(onOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({
        customer_id: inlineCustomer.id,
        customer: inlineCustomer,
      }),
    );
  });

  it("lets a zero-product user submit a custom one-off item directly", async () => {
    const user = userEvent.setup();
    await renderForm({
      customersPromise: ok(page([acme])),
      productsPromise: ok(page<Product>([])),
    });

    await choose(
      user,
      screen.getByRole("combobox", { name: "Customer" }),
      "Acme Corp",
    );
    await user.type(screen.getByLabelText("Item description"), "Site visit");
    await user.type(screen.getByLabelText("Unit price"), "125");
    await user.click(screen.getByRole("button", { name: "Create Invoice" }));

    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        customer_id: acme.id,
        status: "draft",
        tax_rate: 0,
        total_override: null,
        due_date: null,
        items: [
          {
            product_id: null,
            description: "Site visit",
            quantity: 1,
            unit_price: 125,
          },
        ],
      }),
    );
  });

  it("treats a customers error like having none and still renders inline CTA when orgId is null", async () => {
    m.orgId = null;
    await renderForm({
      customersPromise: fail("down"),
      productsPromise: ok(page<Product>([])),
    });
    expect(
      screen.getByRole("button", { name: "Add Customer for" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New Product for" }),
    ).toBeInTheDocument();
  });

  it("creates optimistically with the computed total", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-01") });
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    await renderForm({ onOptimistic });
    const [customerSelect, , , productSelect] = screen.getAllByRole("combobox");
    await choose(user, customerSelect, "Acme Corp");
    await choose(user, productSelect, "Design");
    await user.type(screen.getByLabelText("Tax Rate (%)"), "50");
    await user.click(screen.getByRole("button", { name: "Create Invoice" }));

    await waitFor(() => expect(onOptimistic).toHaveBeenCalledOnce());
    expect(onOptimistic).toHaveBeenCalledWith({
      id: expect.stringMatching(/^opt-/),
      customer_id: acme.id,
      org_id: ORG,
      status: "draft",
      tax_rate: 50,
      total: 60,
      total_override: null,
      due_date: null,
      invoice_number: null,
      invoice_prefix: null,
      created_at: "2026-03-01T00:00:00.000Z",
      customer: acme,
    });
    expect(m.create).toHaveBeenCalledOnce();
  });

  it("edits an existing invoice", async () => {
    const user = userEvent.setup();
    const existing = fullInvoice({ tax_rate: 5, status: "paid" });
    await renderForm({ initialData: existing });

    expect(
      screen.getByRole("heading", { name: "Edit Invoice" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Update the invoice details below."),
    ).toBeInTheDocument();
    expect(grandTotal()).toBe("$210.00");

    await user.click(screen.getByRole("button", { name: "Update Invoice" }));
    await waitFor(() =>
      expect(m.update).toHaveBeenCalledWith({
        id: existing.id,
        customer_id: existing.customer_id,
        status: "paid",
        tax_rate: 5,
        total_override: null,
        due_date: null,
        items: [
          {
            product_id: consulting.id,
            description: null,
            quantity: 2,
            unit_price: 100,
          },
        ],
      }),
    );
    expect(m.create).not.toHaveBeenCalled();
  });

  it("edits optimistically, keeping the invoice's id and date", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    const existing = fullInvoice({
      // A null tax rate from older rows still counts as zero.
      tax_rate: null as unknown as number,
    });
    await renderForm({ initialData: existing, onOptimistic });
    await user.click(screen.getByRole("button", { name: "Update Invoice" }));

    await waitFor(() => expect(onOptimistic).toHaveBeenCalledOnce());
    expect(onOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({
        id: existing.id,
        created_at: existing.created_at,
        tax_rate: 0,
        total: 200,
      }),
    );
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: existing.id }),
    );
  });

  it("bills a manual total instead of the computed one", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    const existing = fullInvoice({ tax_rate: 5 });
    await renderForm({ initialData: existing, onOptimistic });
    const override = screen.getByLabelText("Manual Total (optional)");
    expect(override).toHaveValue(null);
    await user.type(override, "150");
    expect(grandTotal()).toBe("$150.00");
    await user.click(screen.getByRole("button", { name: "Update Invoice" }));
    await waitFor(() =>
      expect(m.update).toHaveBeenCalledWith(
        expect.objectContaining({ total_override: 150 }),
      ),
    );
    expect(onOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({ total: 150, total_override: 150 }),
    );
    await user.clear(override);
    expect(grandTotal()).toBe("$210.00");
  });

  it("keeps and lets you edit an invoice's one-off items and manual total", async () => {
    const user = userEvent.setup();
    const existing = fullInvoice({
      total_override: 99,
      items: [
        {
          ...fullInvoice().items[0],
          product_id: null,
          description: "Call-out fee",
          product: null,
        },
      ],
    });
    await renderForm({ initialData: existing });
    const descInput = screen.getByLabelText("Item description");
    expect(descInput).toHaveValue("Call-out fee");
    expect(screen.getByText("(one-off)")).toBeInTheDocument();
    expect(screen.getByLabelText("Manual Total (optional)")).toHaveValue(99);
    await user.click(screen.getByRole("button", { name: "Update Invoice" }));
    await waitFor(() =>
      expect(m.update).toHaveBeenCalledWith(
        expect.objectContaining({
          total_override: 99,
          items: [
            {
              product_id: null,
              description: "Call-out fee",
              quantity: 2,
              unit_price: 100,
            },
          ],
        }),
      ),
    );
  });

  it("asks for a product on an item that has neither product nor description", async () => {
    await renderForm({
      initialData: fullInvoice({
        items: [
          {
            ...fullInvoice().items[0],
            product_id: null,
            description: null,
            product: null,
          },
        ],
      }),
    });
    expect(screen.getByText("Select product")).toBeInTheDocument();
  });

  it("sets the due date from the payment terms, counted from today", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-11-11T12:00:00Z"),
    });
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    await renderForm({ onOptimistic });
    const [customerSelect, , termsSelect, productSelect] =
      screen.getAllByRole("combobox");
    expect(termsSelect).toHaveTextContent("Due upon receipt");
    expect(
      screen.getByText("Due upon receipt", { selector: "p" }),
    ).toBeVisible();

    await choose(user, customerSelect, "Acme Corp");
    await choose(user, productSelect, "Design");
    await choose(user, termsSelect, "Net 30");
    expect(screen.getByText("Due Dec 11, 2026")).toBeInTheDocument();
    expect(screen.queryByLabelText("Due date")).not.toBeInTheDocument();

    await choose(user, termsSelect, "Net 15");
    expect(screen.getByText("Due Nov 26, 2026")).toBeInTheDocument();

    // A custom date starts from the current one, and can be changed.
    await choose(user, termsSelect, "Custom date");
    const custom = screen.getByLabelText("Due date");
    expect(custom).toHaveValue("2026-11-26");
    await user.clear(custom);
    expect(
      screen.getByText("Due upon receipt", { selector: "p" }),
    ).toBeVisible();
    await user.type(custom, "2027-01-15");
    expect(screen.getByText("Due Jan 15, 2027")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Create Invoice" }));
    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith(
        expect.objectContaining({ due_date: "2027-01-15" }),
      ),
    );
    expect(onOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({ due_date: "2027-01-15" }),
    );
    vi.useRealTimers();
  });

  it("starts a custom date on the invoice date when there's no due date", async () => {
    const user = userEvent.setup();
    await renderForm({ initialData: fullInvoice() });
    await choose(user, screen.getAllByRole("combobox")[2], "Custom date");
    // fullInvoice is dated Jan 15, 2026.
    expect(screen.getByLabelText("Due date")).toHaveValue("2026-01-15");
  });

  it("reads an invoice's terms from its due date, and can clear them", async () => {
    const user = userEvent.setup();
    const existing = fullInvoice({
      due_date: "2026-01-30",
      invoice_number: 42,
      invoice_prefix: "INV",
    });
    const onOptimistic = vi.fn();
    await renderForm({ initialData: existing, onOptimistic });
    const termsSelect = screen.getAllByRole("combobox")[2];
    // fullInvoice is dated Jan 15, 2026, so Jan 30 is Net 15.
    expect(termsSelect).toHaveTextContent("Net 15");
    expect(screen.getByText("Due Jan 30, 2026")).toBeInTheDocument();

    await choose(user, termsSelect, "Due upon receipt");
    await user.click(screen.getByRole("button", { name: "Update Invoice" }));
    await waitFor(() =>
      expect(m.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: existing.id, due_date: null }),
      ),
    );
    expect(onOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({ invoice_number: 42, invoice_prefix: "INV" }),
    );
  });

  it("shows a disabled Saving... button while saving", async () => {
    m.creating = true;
    await renderForm();
    const submit = screen.getByRole("button", { name: /Saving/ });
    expect(submit).toBeDisabled();
  });
});
