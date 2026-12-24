import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerForm } from "@/components/forms/customer-form";
import { customer, ORG } from "../helpers-forms/fixtures";

const m = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  creating: false,
  updating: false,
  orgId: "org_1" as string | null,
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ orgId: m.orgId }),
}));
vi.mock("@/mutations/customers", () => ({
  useCreateCustomer: () => ({ mutate: m.create, isPending: m.creating }),
  useUpdateCustomer: () => ({ mutate: m.update, isPending: m.updating }),
}));

const blankContact = {
  phone: "",
  address_line1: "",
  address_line2: "",
  city: "",
  region: "",
  postal_code: "",
  country: "",
};

beforeEach(() => {
  m.creating = false;
  m.updating = false;
  m.orgId = ORG;
});

describe("CustomerForm", () => {
  it("renders as a card with optional contact fields collapsed by default", () => {
    render(<CustomerForm orgId={ORG} />);
    expect(screen.getByText("Add New Customer")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Enter the customer's details to add them to your database.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Customer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add phone & address/i }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("Phone")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Company Name/)).toHaveAttribute(
      "autocomplete",
      "organization",
    );
    expect(screen.getByLabelText(/Email Address/)).toHaveAttribute(
      "autocomplete",
      "email",
    );
  });

  it("blocks submit on invalid input, focuses first invalid field, and clears errors as fixed", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    render(<CustomerForm orgId={ORG} onOptimistic={onOptimistic} isModal />);

    await user.click(screen.getByRole("button", { name: "Save Customer" }));

    expect(
      await screen.findByText("Name must be at least 2 characters"),
    ).toBeInTheDocument();
    expect(screen.getByText("Invalid email address")).toBeInTheDocument();
    const nameInput = screen.getByLabelText(/Company Name/);
    const emailInput = screen.getByLabelText(/Email Address/);
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveFocus();
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(onOptimistic).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();

    // Typing fixes each field's error immediately.
    await user.type(nameInput, "Globex");
    expect(
      screen.queryByText("Name must be at least 2 characters"),
    ).not.toBeInTheDocument();
    expect(nameInput).toHaveAttribute("aria-invalid", "false");

    await user.type(emailInput, "hi@globex.com");
    expect(screen.queryByText("Invalid email address")).not.toBeInTheDocument();
    expect(emailInput).toHaveAttribute("aria-invalid", "false");
  });

  it("validates dirty fields on blur without yelling while untouched", async () => {
    const user = userEvent.setup();
    render(<CustomerForm orgId={ORG} />);
    const nameInput = screen.getByLabelText(/Company Name/);
    const emailInput = screen.getByLabelText(/Email Address/);

    // Blurring untouched inputs does not show errors.
    await user.click(nameInput);
    await user.click(emailInput);
    await user.tab();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Typing an invalid value then blurring shows the inline error.
    await user.type(nameInput, "A");
    await user.tab();
    expect(
      screen.getByText("Name must be at least 2 characters"),
    ).toBeInTheDocument();

    await user.type(emailInput, "not-an-email");
    await user.tab();
    expect(screen.getByText("Invalid email address")).toBeInTheDocument();
  });

  it("creates an active customer with what was typed", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    render(<CustomerForm orgId={ORG} onOptimistic={onOptimistic} isModal />);

    expect(screen.queryByText("Add New Customer")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Company Name/), "Globex");
    await user.type(screen.getByLabelText(/Email Address/), "hi@globex.com");
    await user.click(screen.getByRole("button", { name: "Save Customer" }));

    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        name: "Globex",
        email: "hi@globex.com",
        ...blankContact,
        status: "active",
      }),
    );
    expect(onOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Globex",
        email: "hi@globex.com",
        org_id: ORG,
        status: "active",
        id: expect.any(String),
      }),
    );
    expect(m.update).not.toHaveBeenCalled();
  });

  it("fires onCreated with the persisted customer and falls back to auth orgId", async () => {
    const user = userEvent.setup();
    const created = customer({ name: "Initech", email: "hi@initech.com" });
    m.create.mockImplementation(
      (_payload: unknown, opts?: { onSuccess?: (c: unknown) => void }) => {
        opts?.onSuccess?.(created);
      },
    );
    const onCreated = vi.fn();
    const onOptimistic = vi.fn();
    render(<CustomerForm onCreated={onCreated} onOptimistic={onOptimistic} />);

    await user.type(screen.getByLabelText(/Company Name/), "Initech");
    await user.type(screen.getByLabelText(/Email Address/), "hi@initech.com");
    await user.click(screen.getByRole("button", { name: "Save Customer" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    expect(onOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({ org_id: ORG }),
    );
  });

  it("falls back to empty string when neither prop nor auth has orgId", async () => {
    m.orgId = null;
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    render(<CustomerForm onOptimistic={onOptimistic} />);
    await user.type(screen.getByLabelText(/Company Name/), "Initech");
    await user.type(screen.getByLabelText(/Email Address/), "hi@initech.com");
    await user.click(screen.getByRole("button", { name: "Save Customer" }));
    await waitFor(() =>
      expect(onOptimistic).toHaveBeenCalledWith(
        expect.objectContaining({ org_id: "" }),
      ),
    );
  });

  it("edits an existing customer, keeping its id and status", async () => {
    const user = userEvent.setup();
    const existing = customer({ status: "disabled" });
    const onOptimistic = vi.fn();
    render(
      <CustomerForm
        orgId={ORG}
        initialData={existing}
        onOptimistic={onOptimistic}
      />,
    );

    expect(screen.getByText("Edit Customer")).toBeInTheDocument();
    expect(
      screen.getByText("Update the customer's details below."),
    ).toBeInTheDocument();
    const name = screen.getByLabelText(/Company Name/);
    expect(name).toHaveValue("Acme Corp");
    await user.clear(name);
    await user.type(name, "Acme Inc");
    await user.click(screen.getByRole("button", { name: "Update Customer" }));

    await waitFor(() =>
      expect(m.update).toHaveBeenCalledWith({
        name: "Acme Inc",
        email: existing.email,
        ...blankContact,
        id: existing.id,
        status: "disabled",
      }),
    );
    expect(onOptimistic).toHaveBeenCalledWith({
      name: "Acme Inc",
      email: existing.email,
      ...blankContact,
      id: existing.id,
      org_id: ORG,
      status: "disabled",
    });
    expect(m.create).not.toHaveBeenCalled();
  });

  it("expands optional contact fields on toggle and saves phone and address", async () => {
    const user = userEvent.setup();
    render(<CustomerForm orgId={ORG} />);
    await user.type(screen.getByLabelText(/Company Name/), "Globex");
    await user.type(screen.getByLabelText(/Email Address/), "hi@globex.com");

    const toggle = screen.getByRole("button", {
      name: /Add phone & address/i,
    });
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await user.type(screen.getByLabelText("Phone"), "403-555-0100");
    await user.type(screen.getByLabelText("Address"), "1 Main St");
    await user.type(screen.getByLabelText("Address Line 2"), "Suite 4");
    await user.type(screen.getByLabelText("City"), "Calgary");
    await user.type(screen.getByLabelText("Province / State"), "AB");
    await user.type(screen.getByLabelText("Postal Code"), "T2P 1J9");
    await user.type(screen.getByLabelText("Country"), "Canada");
    expect(screen.getByLabelText("Phone")).toHaveAttribute("type", "tel");
    expect(screen.getByLabelText("Phone")).toHaveAttribute(
      "autocomplete",
      "tel",
    );
    expect(screen.getByLabelText("City")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Postal Code")).toHaveAttribute(
      "autocomplete",
      "postal-code",
    );
    await user.click(screen.getByRole("button", { name: "Save Customer" }));
    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        name: "Globex",
        email: "hi@globex.com",
        phone: "403-555-0100",
        address_line1: "1 Main St",
        address_line2: "Suite 4",
        city: "Calgary",
        region: "AB",
        postal_code: "T2P 1J9",
        country: "Canada",
        status: "active",
      }),
    );
  });

  it("auto-expands phone and address when editing a customer who has them", () => {
    render(
      <CustomerForm
        orgId={ORG}
        initialData={customer({ phone: "555", city: "Banff", country: null })}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Add phone & address/i }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Phone")).toHaveValue("555");
    expect(screen.getByLabelText("City")).toHaveValue("Banff");
    expect(screen.getByLabelText("Country")).toHaveValue("");
  });

  it("shows a disabled saving button while a mutation runs", () => {
    m.updating = true;
    render(<CustomerForm orgId={ORG} />);
    const button = screen.getByRole("button", { name: /Saving/ });
    expect(button).toBeDisabled();
  });
});
