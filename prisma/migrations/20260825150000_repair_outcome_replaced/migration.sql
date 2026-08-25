-- Rename enum value: "claimed_replaced" baked Route ("this was a claim") into the Resolution name.
-- See docs/adr/0006-unify-repair-resolution-vocabulary.md
ALTER TYPE "RepairOutcome" RENAME VALUE 'claimed_replaced' TO 'replaced';
