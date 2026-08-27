-- CreateEnum
CREATE TYPE "ComponentSource" AS ENUM ('manual', 'agent_sync');

-- AlterTable
ALTER TABLE "asset_components" ADD COLUMN     "source" "ComponentSource" NOT NULL DEFAULT 'manual';

-- Backfill: แถวเดิมที่ asset-link.ts (BOM sync) เคยสร้างให้อัตโนมัติ มี notes กำกับไว้เป็นข้อความ
-- คงที่เสมอ ("เพิ่มอัตโนมัติจากข้อมูล Agent Computers" หรือมีวงเล็บ "ไม่มี serial จาก BIOS/WMI" ต่อท้าย)
-- ใช้ข้อความนี้ backfill ค่า source ของแถวที่มีอยู่ก่อน migration นี้ครั้งเดียว
UPDATE "asset_components"
SET "source" = 'agent_sync'
WHERE "notes" LIKE 'เพิ่มอัตโนมัติจากข้อมูล Agent Computers%';
