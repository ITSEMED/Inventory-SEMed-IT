-- เพิ่มหมวดงาน PM ให้ผูกกับหมวดอุปกรณ์จริง (AssetCategory) แทนการจำกัดแค่ 6 ค่าเดิม
-- (computer/printer/network/cctv/server/custom) — ทำให้ตั้ง PM ให้ UPS/TV/Access
-- Control/Access Point ไม่ได้มาก่อน ต้องยัดลง "กำหนดเอง" แล้วพิมพ์ checklist เอง
--
-- ⚠️ Postgres ห้ามใช้ค่า enum ใหม่ในทรานแซกชันเดียวกับที่เพิ่งเพิ่มมัน (prisma migrate
-- ครอบทั้งไฟล์ไว้ใน transaction เดียว) — เหตุผลเดียวกับคำเตือนที่ schema.prisma:89-91
-- ไฟล์นี้จึงทำแค่ ADD VALUE + ADD COLUMN; backfill category_code ด้านล่างไม่แตะค่า enum
-- ใหม่เลย (map จาก device_type เดิม/asset.category_id ที่มีอยู่แล้ว) จึงอยู่ไฟล์เดียวกันได้
ALTER TYPE "PmDeviceType" ADD VALUE IF NOT EXISTS 'ups';
ALTER TYPE "PmDeviceType" ADD VALUE IF NOT EXISTS 'tv';
ALTER TYPE "PmDeviceType" ADD VALUE IF NOT EXISTS 'access_control';
ALTER TYPE "PmDeviceType" ADD VALUE IF NOT EXISTS 'access_point';

ALTER TABLE "pm_batches" ADD COLUMN "category_code" VARCHAR(5);
ALTER TABLE "pm_schedules" ADD COLUMN "category_code" VARCHAR(5);

-- backfill pm_schedules: ถ้ามี asset ผูกอยู่ ใช้หมวดจริงของ asset นั้น (แม่นกว่า device_type
-- เดิมที่บางครั้งเดาจาก category — เช่น "server" ที่จริงเป็นหมวด 01 เหมือน "computer")
UPDATE "pm_schedules" ps
SET "category_code" = ac."code"
FROM "assets" a
JOIN "asset_categories" ac ON ac."id" = a."category_id"
WHERE ps."asset_id" = a."id" AND ps."category_code" IS NULL;

-- ที่เหลือ (ไม่มี asset ผูกไว้) map จาก device_type เดิมตามตารางที่ pm/page.tsx เคยใช้
UPDATE "pm_schedules"
SET "category_code" = CASE "device_type"
  WHEN 'computer' THEN '01'
  WHEN 'server'   THEN '01'
  WHEN 'cctv'     THEN '12'
  WHEN 'network'  THEN '13'
  WHEN 'printer'  THEN '14'
  ELSE NULL
END
WHERE "category_code" IS NULL;

-- pm_batches ไม่มี asset เดี่ยว (ผูกได้หลายเครื่องผ่าน pm_schedules) — map จาก device_type อย่างเดียว
UPDATE "pm_batches"
SET "category_code" = CASE "device_type"
  WHEN 'computer' THEN '01'
  WHEN 'server'   THEN '01'
  WHEN 'cctv'     THEN '12'
  WHEN 'network'  THEN '13'
  WHEN 'printer'  THEN '14'
  ELSE NULL
END
WHERE "category_code" IS NULL;
