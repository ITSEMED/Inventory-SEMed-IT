-- ยกเลิก+ลงรายการใหม่แทนการแก้ทับ/ลบทิ้ง — คอลัมน์ใหม่ nullable ทั้งหมด ไม่มี backfill ไม่แตะแถวเดิม
--
-- (drift เดิมที่ `migrate diff` พ่นมาด้วย — DROP INDEX repair_requests_deleted_at_idx
--  และ ALTER ups_batteries.installed_date SET DEFAULT — จงใจไม่รวม ดูเหตุผลใน 20260802000000_alert_acks)

-- AlterTable
ALTER TABLE "asset_movements" ADD COLUMN     "corrects_movement_id" INTEGER,
ADD COLUMN     "void_reason" TEXT,
ADD COLUMN     "voided_at" TIMESTAMP(3),
ADD COLUMN     "voided_by_email" VARCHAR(120);

-- CreateIndex
CREATE UNIQUE INDEX "asset_movements_corrects_movement_id_key" ON "asset_movements"("corrects_movement_id");

-- CreateIndex
CREATE INDEX "asset_movements_voided_at_idx" ON "asset_movements"("voided_at");

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_corrects_movement_id_fkey" FOREIGN KEY ("corrects_movement_id") REFERENCES "asset_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

