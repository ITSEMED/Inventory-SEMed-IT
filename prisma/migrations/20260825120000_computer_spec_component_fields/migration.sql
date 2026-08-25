-- AlterTable
ALTER TABLE "asset_computer_specs"
  ADD COLUMN "storage" VARCHAR(100),
  ADD COLUMN "motherboard" VARCHAR(150),
  ADD COLUMN "psu" VARCHAR(100),
  ADD COLUMN "case_chassis" VARCHAR(100),
  ADD COLUMN "cooler" VARCHAR(100),
  ADD COLUMN "other_spec" VARCHAR(150);
