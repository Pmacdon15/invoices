import { redirect } from "next/navigation";

export type ActionErrorReason =
  | "Not authorized"
  | "Validation failed"
  | "Unknown Db error"
  | "Over organization membership limit"
  | "Db failed to create product"
  | "Db failed to update product"
  | "Db failed to delete product"
  | "Db failed to create customer"
  | "Db failed to update customer"
  | "Db failed to delete customer"
  | "Db failed to create invoice"
  | "Db failed to update invoice"
  | "Db failed to delete invoice"
  | "Failed to send invoice"
  | "Db failed to create quote"
  | "Db failed to update quote"
  | "Db failed to delete quote"
  | "Db failed to convert quote"
  | "Failed to send quote"
  | "Converted quotes cannot be edited"
  | "Quote not found or not authorized"
  | "Quote has already been converted to an invoice"
  | "Failed to verify limits"
  | "Admins only"
  | "Db failed to update settings"
  | "Customer not found or is disabled"
  | "One or more products are not found or are disabled"
  | `Usage limit reached, limit: ${string}`
  | "Test";

export interface ActionError {
  reason: ActionErrorReason;
  message?: string;
  errors?: Record<string, unknown>;
}

function isUsageLimitError(
  reason: ActionErrorReason,
): reason is `Usage limit reached, limit: ${string}` {
  return reason.startsWith("Usage limit reached");
}

export function handleMutationError(error: ActionError) {
  const { reason, errors } = error;

  if (isUsageLimitError(reason)) {
    return { message: reason };
  }

  switch (reason) {
    case "Not authorized":
      redirect("/");
      break;

    case "Validation failed":
      return {
        message: "Data validation on submitted data has failed",
        errors: errors,
      };

    case "Failed to verify limits":
    case "Admins only":
    case "Db failed to update settings":
    case "Customer not found or is disabled":
    case "One or more products are not found or are disabled":
    case "Unknown Db error":
    case "Over organization membership limit":
    case "Db failed to create product":
    case "Db failed to update product":
    case "Db failed to delete product":
    case "Db failed to create customer":
    case "Db failed to update customer":
    case "Db failed to delete customer":
    case "Db failed to create invoice":
    case "Db failed to update invoice":
    case "Db failed to delete invoice":
    case "Failed to send invoice":
    case "Db failed to create quote":
    case "Db failed to update quote":
    case "Db failed to delete quote":
    case "Db failed to convert quote":
    case "Failed to send quote":
    case "Converted quotes cannot be edited":
    case "Quote not found or not authorized":
    case "Quote has already been converted to an invoice":
    case "Test":
      return { message: reason };

    default:
      throw new Error(`Unhandled error reason: ${reason satisfies never}`);
  }
}
