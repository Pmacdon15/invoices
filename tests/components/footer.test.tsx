import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Footer } from "@/components/footer";

describe("Footer", () => {
  it("links to the terms, privacy and AI connector pages", () => {
    render(<Footer />);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("InvoicePro");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "AI connector" })).toHaveAttribute(
      "href",
      "/mcp",
    );
    expect(screen.getByText(/© 2026/)).toBeInTheDocument();
  });
});
