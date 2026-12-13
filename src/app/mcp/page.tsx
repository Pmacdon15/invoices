import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "AI connector (MCP) - InvoicePro",
  description:
    "Connect InvoicePro to Claude or another AI assistant through its MCP server, and manage customers, products and invoices by asking.",
};

const SERVER_URL = "https://www.invoicepro.patmac.ca/api/mcp";
const SUPPORT_EMAIL = "patrick@patmac.ca";

// Tool titles as registered in src/mcp/server.ts, split by readOnlyHint.
const readTools = [
  "List organizations",
  "Get organization and plan",
  "Get stats",
  "List customers",
  "Get a customer",
  "List products",
  "List invoices",
  "Show an invoice",
  "Get an invoice PDF",
];

const writeTools = [
  "Set or remove the logo",
  "Set the invoice number prefix",
  "Add a customer",
  "Edit a customer",
  "Delete a customer",
  "Add a product",
  "Edit a product",
  "Delete a product",
  "Create an invoice",
  "Edit an invoice",
  "Change an invoice's status",
  "Email an invoice",
  "Delete an invoice",
];

export default function McpPage() {
  return (
    <div className="container mx-auto max-w-3xl py-12 px-4">
      <h1 className="text-3xl font-bold mb-6">
        Connect InvoicePro to your AI assistant
      </h1>
      <div className="space-y-6 text-muted-foreground">
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">
            What it does
          </h2>
          <p>
            InvoicePro has an MCP server, so an AI assistant can do what the app
            does for you: look up and manage your customers and products,
            create, edit and email invoices, mark them sent or paid, download
            PDFs, read your stats, and set your logo and invoice number prefix.
            It asks you before it adds a customer or product, emails an invoice
            or deletes anything.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">
            Server URL
          </h2>
          <p>
            <code className="font-mono text-sm text-foreground break-all">
              {SERVER_URL}
            </code>
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">
            Connect in Claude
          </h2>
          <ol className="list-decimal pl-6 mt-2 space-y-1">
            <li>
              Open <strong>Settings</strong>, then <strong>Connectors</strong>.
            </li>
            <li>
              Select <strong>Add custom connector</strong> and paste the server
              URL above.
            </li>
            <li>
              Select <strong>Connect</strong>, then sign in with your InvoicePro
              account and approve access.
            </li>
          </ol>
          <p className="mt-2">
            Any MCP client that supports remote servers with OAuth sign-in, such
            as Google Antigravity or ChatGPT developer mode, can connect with
            the same URL.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">
            What your assistant can do
          </h2>
          <h3 className="font-semibold text-foreground mt-4">
            Reads your data
          </h3>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            {readTools.map((title) => (
              <li key={title}>{title}</li>
            ))}
          </ul>
          <h3 className="font-semibold text-foreground mt-4">Makes changes</h3>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            {writeTools.map((title) => (
              <li key={title}>{title}</li>
            ))}
          </ul>
          <p className="mt-2">
            Plan limits apply exactly as in the app. Emailing invoices and
            reading stats work only if your organization's plan includes them;
            see{" "}
            <Link href="/plans" className="text-primary hover:underline">
              Plans
            </Link>
            .
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">
            Your data
          </h2>
          <p>
            The connector reaches your InvoicePro data only after you sign in,
            and only in your own organizations. You can disconnect it at any
            time in your AI app. See our{" "}
            <Link href="/privacy" className="text-primary hover:underline">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link href="/terms" className="text-primary hover:underline">
              Terms of Service
            </Link>
            .
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">
            Support
          </h2>
          <p>
            For help or to report a problem, email{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-primary hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
