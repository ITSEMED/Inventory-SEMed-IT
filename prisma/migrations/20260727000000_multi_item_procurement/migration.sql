-- Phase 8a: คำขอเบิกหลายรายการต่อใบ
-- NB: ตัด drift เดิม (repair_requests index / ups_batteries default) ออก — migration นี้แตะเฉพาะ procurement

-- CreateEnum
CREATE TYPE "ProcurementItemStatus" AS ENUM ('pending', 'awaiting_stock', 'issued', 'cancelled');

-- AlterTable: คอลัมน์เดิมบนใบเป็น nullable (ยังไม่ลบ — เก็บเป็นตาข่ายกันพลาด 1 รอบปล่อย)
ALTER TABLE "procurement_requests" ALTER COLUMN "item_description" DROP NOT NULL,
ALTER COLUMN "quantity" DROP NOT NULL;

-- CreateTable
CREATE TABLE "procurement_request_items" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "line_no" INTEGER NOT NULL,
    "item_description" TEXT NOT NULL,
    "stock_item_id" INTEGER,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "category_id" INTEGER,
    "request_kind" VARCHAR(20) NOT NULL DEFAULT 'new',
    "old_asset_id" INTEGER,
    "status" "ProcurementItemStatus" NOT NULL DEFAULT 'pending',
    "issue_mode" VARCHAR(20),
    "created_stock_item_id" INTEGER,
    "created_asset_id" INTEGER,
    "issued_at" TIMESTAMP(3),
    "issued_by_email" VARCHAR(120),
    "resolution_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "procurement_request_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "procurement_request_items_status_idx" ON "procurement_request_items"("status");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_request_items_request_id_line_no_key" ON "procurement_request_items"("request_id", "line_no");

-- AddForeignKey
ALTER TABLE "procurement_request_items" ADD CONSTRAINT "procurement_request_items_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "procurement_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_request_items" ADD CONSTRAINT "procurement_request_items_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_request_items" ADD CONSTRAINT "procurement_request_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: ทุกใบที่มีอยู่ → รายการลูก 1 แถว (line_no = 1) คัดลอกค่าเดิมครบทุกช่อง
INSERT INTO "procurement_request_items"
  ("request_id", "line_no", "item_description", "stock_item_id", "quantity", "category_id",
   "request_kind", "old_asset_id", "status", "issue_mode",
   "created_stock_item_id", "created_asset_id", "issued_at", "created_at", "updated_at")
SELECT
  r."id", 1, COALESCE(r."item_description", '(ไม่ระบุ)'), r."stock_item_id", COALESCE(r."quantity", 1), r."category_id",
  COALESCE(r."request_kind", 'new'), r."old_asset_id",
  CASE
    WHEN r."status" = 'issued' THEN 'issued'::"ProcurementItemStatus"
    WHEN r."status" IN ('rejected', 'cancelled') THEN 'cancelled'::"ProcurementItemStatus"
    ELSE 'pending'::"ProcurementItemStatus"
  END,
  CASE WHEN r."status" = 'issued' THEN 'internal' ELSE NULL END,
  r."created_stock_item_id", r."created_asset_id",
  CASE WHEN r."status" = 'issued' THEN r."closed_at" ELSE NULL END,
  r."created_at", r."updated_at"
FROM "procurement_requests" r;
