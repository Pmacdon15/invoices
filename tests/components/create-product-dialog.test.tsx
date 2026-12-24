import "./helpers-forms/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateProductDialog } from "@/components/create-product-dialog";
import { ORG, product } from "./helpers-forms/fixtures";

const m = vi.hoisted(() => ({
  orgId: "org_1" as string | null,
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ orgId: m.orgId }),
}));

const created = product({ name: "Widget" });
vi.mock("@/components/forms/product-form", () => ({
  ProductForm: ({
    orgId,
    isModal,
    onOptimistic,
    onCreated,
  }: {
    orgId: string;
    isModal: boolean;
    onOptimistic: (p: unknown) => void;
    onCreated?: (p: unknown) => void;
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

describe("CreateProductDialog", () => {
  it("opens the form, hands the new product up and closes", async () => {
    const user = userEvent.setup();
    const onOptimistic = vi.fn();
    render(<CreateProductDialog orgId={ORG} onOptimistic={onOptimistic} />);

    await user.click(screen.getByRole("button", { name: /Add Product/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Add New Product");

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
      <CreateProductDialog
        triggerLabel="New Product"
        triggerVariant="outline"
        triggerSize="sm"
        onOptimistic={onOptimistic}
        onCreated={onCreated}
      />,
    );

    await user.click(screen.getByRole("button", { name: /New Product/ }));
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
    render(<CreateProductDialog />);
    await user.click(screen.getByRole("button", { name: /Add Product/ }));
    await user.click(screen.getByRole("button", { name: "Fake save true" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
