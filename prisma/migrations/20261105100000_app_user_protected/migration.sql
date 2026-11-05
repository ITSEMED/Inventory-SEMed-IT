-- Super admin ที่ผู้ดูแลระบบคนอื่นลบ/ปิด/แก้ไม่ได้ (ผู้ใช้สั่ง 2569-11-05)
-- ตั้งธงได้ทางฐานข้อมูลเท่านั้น — ไม่มีปุ่มในหน้าเว็บ
ALTER TABLE "app_users" ADD COLUMN "is_protected" BOOLEAN NOT NULL DEFAULT false;

UPDATE "app_users" SET "is_protected" = true WHERE lower("email") = 'admin@semed.co.th';
