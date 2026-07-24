-- Phase 10: วิธีได้มาของครุภัณฑ์ (acquisition source) สำหรับรายงานรับเข้า
-- NB: ตัด drift เดิม (repair_requests index / ups_batteries default) ออก — แตะเฉพาะ assets

-- CreateEnum
CREATE TYPE "AcquisitionSource" AS ENUM ('purchase', 'from_stock', 'donation', 'transfer');

-- AlterTable (nullable — additive ปลอดภัย ไม่กระทบข้อมูลเดิม)
ALTER TABLE "assets" ADD COLUMN "acquisition_source" "AcquisitionSource";

-- Backfill: asset ที่ถูกสร้างจากการตัดสต็อก → from_stock (อ้างจาก stock_transactions.created_asset_id)
UPDATE "assets" SET "acquisition_source" = 'from_stock'
WHERE "id" IN (SELECT "created_asset_id" FROM "stock_transactions" WHERE "created_asset_id" IS NOT NULL);

-- Backfill: ครุภัณฑ์เดิมที่เหลือ → purchase (ของที่มีอยู่ส่วนใหญ่คือซื้อมา · แก้รายตัวได้ภายหลัง)
UPDATE "assets" SET "acquisition_source" = 'purchase' WHERE "acquisition_source" IS NULL;
