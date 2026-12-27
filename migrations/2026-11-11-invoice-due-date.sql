-- Runs on every production deploy (scripts/migrate.ts), so it must stay safe to run again.
-- The date an invoice's payment is due; NULL means due upon receipt.

ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS due_date DATE;
