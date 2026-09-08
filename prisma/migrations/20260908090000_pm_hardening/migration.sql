-- CreateEnum
CREATE TYPE "InspectionSource" AS ENUM ('pm', 'manual', 'stocktake');

-- AlterEnum
ALTER TYPE "PmDeviceType" ADD VALUE 'tablet';

-- AlterTable
ALTER TABLE "asset_inspections" ADD COLUMN     "source" "InspectionSource" NOT NULL DEFAULT 'manual';

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "pm_required" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "pm_batches" ADD COLUMN     "deleted_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "pm_schedules" ADD COLUMN     "closed_by_email" VARCHAR(120),
ADD COLUMN     "deleted_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "pm_form_templates" (
    "id" SERIAL NOT NULL,
    "pdf_path" TEXT NOT NULL,
    "page_width" DOUBLE PRECISION NOT NULL,
    "page_height" DOUBLE PRECISION NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_email" VARCHAR(120),

    CONSTRAINT "pm_form_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pm_form_field_placements" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "field_key" VARCHAR(60) NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "font_size" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "align" VARCHAR(10) NOT NULL DEFAULT 'left',
    "row_count" INTEGER NOT NULL DEFAULT 1,
    "row_height" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "pm_form_field_placements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pm_print_archives" (
    "id" SERIAL NOT NULL,
    "schedule_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "printed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "printed_by_email" VARCHAR(120),

    CONSTRAINT "pm_print_archives_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pm_form_field_placements_template_id_field_key_key" ON "pm_form_field_placements"("template_id", "field_key");

-- CreateIndex
CREATE INDEX "pm_print_archives_schedule_id_idx" ON "pm_print_archives"("schedule_id");

-- AddForeignKey
ALTER TABLE "pm_form_field_placements" ADD CONSTRAINT "pm_form_field_placements_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "pm_form_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pm_print_archives" ADD CONSTRAINT "pm_print_archives_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "pm_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DataMigration: backfill pmRequired for the PM scope agreed with the user 2569-09-08 (ticket T-C) —
-- category 01 (computer, all subtypes) + 07 (tablet), status active/spare (spare included per decision)
UPDATE "assets" a
SET "pm_required" = true
FROM "asset_categories" c
WHERE a.category_id = c.id
  AND c.code IN ('01', '07')
  AND a.status IN ('active', 'spare');
