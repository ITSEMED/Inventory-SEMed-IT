-- AlterTable
ALTER TABLE "repair_tickets" ADD COLUMN "estimated_cost" DECIMAL(12,2);

-- Data backfill: tickets not yet returned had their "cost" written at open time as an estimate
-- (openRepair/closeRepair used to share one column). Move that value to estimated_cost and clear
-- cost, since cost now means "actual final cost" and must stay null until the ticket is returned.
-- Returned tickets are left untouched — their cost column already holds the real final figure.
UPDATE "repair_tickets"
SET "estimated_cost" = "cost", "cost" = NULL
WHERE "status" <> 'returned' AND "cost" IS NOT NULL;
