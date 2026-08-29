-- CreateEnum
CREATE TYPE "ClaimOutcome" AS ENUM ('pending', 'approved', 'rejected', 'replaced', 'repaired');

-- Defensive: null out any stray value that wouldn't cast (none expected as of 2026-08-29 —
-- live data only has 'pending'/null — but this keeps the migration safe if that ever changes)
UPDATE "repair_tickets"
SET "claim_outcome" = NULL
WHERE "claim_outcome" IS NOT NULL
  AND "claim_outcome" NOT IN ('pending', 'approved', 'rejected', 'replaced', 'repaired');

-- AlterTable
ALTER TABLE "repair_tickets"
  ALTER COLUMN "claim_outcome" TYPE "ClaimOutcome" USING ("claim_outcome"::"ClaimOutcome");
