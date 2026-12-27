-- Runs on every production deploy (scripts/migrate.ts), so it must stay safe to run again.
-- Quotes (estimates/proposals) that can be sent to customers and converted into invoices.

ALTER TABLE org_settings
    ADD COLUMN IF NOT EXISTS quote_prefix TEXT NOT NULL DEFAULT 'QUO',
    ADD COLUMN IF NOT EXISTS last_quote_number INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS quotes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES customers(id),
    total DECIMAL(10, 2) NOT NULL DEFAULT 0,
    tax_rate DECIMAL(5, 2) NOT NULL DEFAULT 0,
    -- A manual total that replaces the computed one; NULL means computed.
    total_override DECIMAL(10, 2),
    -- Status can be 'draft', 'sent', 'accepted', 'declined', 'converted'
    status TEXT NOT NULL DEFAULT 'draft',
    org_id TEXT NOT NULL DEFAULT 'org001a',
    -- The date the quote expires; NULL means no expiry.
    valid_until DATE,
    notes TEXT,
    -- Sequential per org (shown as QUO-0042); the prefix it was numbered with.
    quote_number INTEGER NOT NULL,
    quote_prefix TEXT NOT NULL DEFAULT 'QUO',
    converted_invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
    converted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (org_id, quote_number)
);

CREATE TABLE IF NOT EXISTS quote_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_id UUID REFERENCES quotes(id) ON DELETE CASCADE,
    -- NULL for a one-off line item, which is named by description instead.
    product_id UUID REFERENCES products(id),
    description TEXT,
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price DECIMAL(10, 2) NOT NULL
);
