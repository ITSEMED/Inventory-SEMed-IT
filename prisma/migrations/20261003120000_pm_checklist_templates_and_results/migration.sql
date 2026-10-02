-- PM: แม่แบบ Checklist + ชนิดข้อ + ผลรายข้อ (ผ่าน/ไม่ผ่าน/N/A, ค่าตัวเลข, หมายเหตุ) — ADR 0024
-- เพิ่มอย่างเดียว ไม่ลบ/แก้คอลัมน์เดิม; backfill result จาก checked ไม่แตะ updated_at

-- CreateEnum
CREATE TYPE "PmItemKind" AS ENUM ('section', 'passfail', 'number', 'text');
CREATE TYPE "PmItemResult" AS ENUM ('pass', 'fail', 'na');
CREATE TYPE "PmCycle" AS ENUM ('monthly', 'quarterly', 'yearly', 'adhoc');

-- CreateTable
CREATE TABLE "pm_checklist_templates" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" VARCHAR(500),
    "device_type" "PmDeviceType" NOT NULL,
    "cycle" "PmCycle" NOT NULL DEFAULT 'yearly',
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pm_checklist_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pm_checklist_template_items" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "kind" "PmItemKind" NOT NULL DEFAULT 'passfail',
    "label" VARCHAR(200) NOT NULL,
    "unit" VARCHAR(20),
    "min_value" DECIMAL(12,3),
    "max_value" DECIMAL(12,3),
    "required" BOOLEAN NOT NULL DEFAULT true,
    "rule_key" VARCHAR(50),
    CONSTRAINT "pm_checklist_template_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pm_checklist_templates_code_key" ON "pm_checklist_templates"("code");
CREATE INDEX "pm_checklist_templates_device_type_idx" ON "pm_checklist_templates"("device_type");
CREATE INDEX "pm_checklist_template_items_template_id_idx" ON "pm_checklist_template_items"("template_id");

ALTER TABLE "pm_checklist_template_items" ADD CONSTRAINT "pm_checklist_template_items_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "pm_checklist_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable pm_schedules
ALTER TABLE "pm_schedules" ADD COLUMN "template_id" INTEGER, ADD COLUMN "template_version" INTEGER;
ALTER TABLE "pm_schedules" ADD CONSTRAINT "pm_schedules_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "pm_checklist_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable pm_checklist_items
ALTER TABLE "pm_checklist_items"
  ADD COLUMN "kind" "PmItemKind" NOT NULL DEFAULT 'passfail',
  ADD COLUMN "unit" VARCHAR(20),
  ADD COLUMN "min_value" DECIMAL(12,3),
  ADD COLUMN "max_value" DECIMAL(12,3),
  ADD COLUMN "required" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "result" "PmItemResult",
  ADD COLUMN "value_number" DECIMAL(14,3),
  ADD COLUMN "value_text" VARCHAR(500),
  ADD COLUMN "note" VARCHAR(1000),
  ADD COLUMN "repair_ticket_id" INTEGER;

CREATE INDEX "pm_checklist_items_repair_ticket_id_idx" ON "pm_checklist_items"("repair_ticket_id");
ALTER TABLE "pm_checklist_items" ADD CONSTRAINT "pm_checklist_items_repair_ticket_id_fkey"
  FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: ติ๊กไว้ = ผ่าน (ที่เหลือ result = null = ยังไม่ตอบ)
UPDATE "pm_checklist_items" SET "result" = 'pass' WHERE "checked" = true;

-- AlterTable pm_checklist_item_events
ALTER TABLE "pm_checklist_item_events"
  ADD COLUMN "result" "PmItemResult",
  ADD COLUMN "value_number" DECIMAL(14,3);
