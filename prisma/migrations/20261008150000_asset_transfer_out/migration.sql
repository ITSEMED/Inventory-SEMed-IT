-- Transfer an asset out of the organisation (given away or sold). The asset is not broken,
-- so it gets its own status and movement type instead of being recorded as retired.
ALTER TYPE "AssetStatus" ADD VALUE IF NOT EXISTS 'transferred';
ALTER TYPE "MovementType" ADD VALUE IF NOT EXISTS 'transfer_out';

CREATE TYPE "DisposalKind" AS ENUM ('scrap', 'give', 'sell');

ALTER TABLE "asset_disposals"
  ADD COLUMN "kind" "DisposalKind" NOT NULL DEFAULT 'scrap',
  ADD COLUMN "recipient_person" VARCHAR(160),
  ADD COLUMN "handover_date" DATE,
  ADD COLUMN "document_no" VARCHAR(50),
  ADD COLUMN "sale_price" DECIMAL(12, 2);
