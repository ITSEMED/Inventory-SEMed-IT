-- FM-IT-09 (แก้ไขสิทธิ์) — kind ที่ 3 ของ AccessRequest ต่อจาก grant/revoke (ดู CONTEXT.md, docs/adr/0003)
--
-- ⚠️ Postgres ห้ามใช้ค่า enum ใหม่ในทรานแซกชันเดียวกับที่เพิ่งเพิ่มมัน (prisma migrate ครอบทั้งไฟล์ไว้
-- ในทรานแซกชันเดียว — เหตุผลเดียวกับ 20260810000000_pm_category) ไฟล์นี้จึงทำแค่ ADD VALUE + schema
-- อื่นที่ไม่ต้องใช้ค่า 'modify' เลย ส่วน seed สายอนุมัติ/เช็คลิสต์ของ modify อยู่ไฟล์ถัดไป
ALTER TYPE "AccessRequestKind" ADD VALUE IF NOT EXISTS 'modify';

-- ระบบที่ขอ/แก้ไข/ยกเลิกสิทธิ์ได้ ตอนนี้มี 3 flag ต่อ kind (เดิมมีแค่ for_grant/for_revoke)
ALTER TABLE "access_system_options" ADD COLUMN "for_modify" BOOLEAN NOT NULL DEFAULT true;

-- ล้างข้อมูลตัวอย่าง (sample เท่านั้น — ยืนยันกับผู้ใช้แล้วว่าไม่มีข้อมูลจริงใช้งานอยู่) เพื่อเปลี่ยนรูปแบบ
-- เลขที่เอกสารทั้งระบบเป็น FM-IT-{form}-{revision}-{running} (ดู docs/adr/0003) — cascade ลบตารางลูกเอง
DELETE FROM "access_requests";
