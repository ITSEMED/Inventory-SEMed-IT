-- Cancelling a stock issue no longer deletes the row (the ledger's balance_after chain broke).
-- The original issue becomes 'issue_cancelled' and a 'cancel' line returns the quantity to stock.
ALTER TYPE "StockTxnType" ADD VALUE IF NOT EXISTS 'issue_cancelled';
ALTER TYPE "StockTxnType" ADD VALUE IF NOT EXISTS 'cancel';
