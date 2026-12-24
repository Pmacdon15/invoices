import "./helpers-forms/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateCustomerDialog } from "@/components/create-customer-dialog";
import { customer, ORG } from "./helpers-forms/fixtures";

const m = vi.hoisted(() => ({
  orgId: "org_1" as string | null,
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ orgId: m.orgId }),
}));

const created = customer({ name: "New Co" });
vi.mock("@/components/forms/customer-form", () => ({
  CustomerForm: ({
    orgId,
    isModal,
    onOptimistic,
    onCreated,
  }: {
    orgId: string;
    isModal: boolean;
    onOptimistic: (c: unknown) => void;
    onCreated?: (c: unknown) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onOptimistic(created)}>
        Fake save {orgId} {String(isModal)}
      </button>
      {onCreated && (
        <button type="button" onClick={() => onCreated(created)}>
          Fake created
        </button>
      )}
    </div>
  ),
}));

beforeEach(() => {
  m.orgId = ORG;
});

describe("CreateCustomerDialog", () => {
  it("opens the form, hands the new customer up and closes", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    render(<CreateCustomerDialog orgId={ORG} onOptimistic={onOptimistic} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add Customer/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Add New Customer");

    await user.click(
      screen.getByRole("button", { name: `Fake save ${ORG} true` }),
    );
    expect(onOptimistic).toHaveBeenCalledWith(created);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("waits for onCreated before closing when onCreated is provided", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const onOptimistic = vi.fn();
    render(
      <CreateCustomerDialog
        triggerLabel="New"
        triggerVariant="outline"
        triggerSize="sm"
        onOptimistic={onOptimistic}
        onCreated={onCreated}
      />,
    );

    await user.click(screen.getByRole("button", { name: /New/ }));
    await user.click(
      screen.getByRole("button", { name: `Fake save ${ORG} true` }),
    );
    expect(onOptimistic).toHaveBeenCalledWith(created);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Fake created" }));
    expect(onCreated).toHaveBeenCalledWith(created);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes after saving without callbacks and falls back to empty orgId", async () => {
    m.orgId = null;
    const user = userEvent.setup();
    render(<CreateCustomerDialog />);
    await user.click(screen.getByRole("button", { name: /Add Customer/ }));
    await user.click(screen.getByRole("button", { name: "Fake save true" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
