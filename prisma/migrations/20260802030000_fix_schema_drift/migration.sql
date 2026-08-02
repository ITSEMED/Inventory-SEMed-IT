-- ปิด drift ที่ค้างมานานระหว่าง schema กับ DB จริง (migrate diff พ่นออกมาทุกครั้งที่ทำ migration ใหม่)
--
-- 1) index repair_requests_deleted_at_idx มีอยู่ใน DB จริงมาตลอดแต่ไม่เคยประกาศใน schema
--    → แก้ที่ schema (@@index([deletedAt])) ไม่ต้องมี SQL เพราะ index มีอยู่แล้ว
-- 2) ups_batteries.installed_date: schema ประกาศ @default(now()) แต่ DB ไม่มี default
--    → ตั้ง default ให้ตรงกัน · เป็นการ "เพิ่มค่าเริ่มต้นของแถวใหม่" ไม่แตะแถวเดิมสักแถว

ALTER TABLE "ups_batteries" ALTER COLUMN "installed_date" SET DEFAULT CURRENT_TIMESTAMP;
