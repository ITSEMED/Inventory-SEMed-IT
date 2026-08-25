-- CreateEnum
CREATE TYPE "SiteKind" AS ENUM ('building', 'branch');

-- AlterTable
ALTER TABLE "sites" ADD COLUMN "kind" "SiteKind" NOT NULL DEFAULT 'branch';

-- Backfill: only 111/115/123/PERFECT are buildings (see BUILDING_ONLY_SITE_CODES in src/lib/sites.ts)
UPDATE "sites" SET "kind" = 'building' WHERE "code" IN ('111', '115', '123', 'PERFECT');

-- CreateTable
CREATE TABLE "branch_locations" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branch_locations_branch_id_idx" ON "branch_locations"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "branch_locations_branch_id_label_key" ON "branch_locations"("branch_id", "label");

-- AddForeignKey
ALTER TABLE "branch_locations" ADD CONSTRAINT "branch_locations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
