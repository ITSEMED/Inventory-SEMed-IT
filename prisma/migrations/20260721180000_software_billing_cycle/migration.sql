-- ช่วงสัญญาของ software license: ถาวร / รายปี / เช่ารายเดือน
-- เขียนแบบ idempotent เพื่อให้รันซ้ำได้และไม่ต้องแตะ prod ล่วงหน้า
ALTER TABLE "software_licenses" ADD COLUMN IF NOT EXISTS "billing_cycle" VARCHAR(20);
