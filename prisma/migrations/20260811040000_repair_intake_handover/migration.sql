-- ใบรับซ่อม + ลายเซ็นตอนส่งเครื่องเข้าไอที — หลักฐาน ISO ว่าใครส่งเครื่องมาซ่อม/แผนกไหน/เมื่อไหร่
--
-- เดิมมีลายเซ็นแค่ฝั่ง "รับคืน" (received_by / signature_path) — ฝั่ง "ส่งเข้ามาซ่อม" ไม่มีอะไรเลย
-- คอลัมน์ใหม่ทั้งหมด nullable/ออปชัน ไม่บังคับเซ็น (กันบล็อกงานด่วน) — ของเก่าก่อน migration นี้จึงว่างไว้ ไม่ error
ALTER TABLE "repair_tickets" ADD COLUMN "handed_over_by_name" VARCHAR(100);
ALTER TABLE "repair_tickets" ADD COLUMN "handed_over_by_employee_id" INTEGER;
ALTER TABLE "repair_tickets" ADD COLUMN "handed_over_department_id" INTEGER;
ALTER TABLE "repair_tickets" ADD COLUMN "intake_signature_path" TEXT;

ALTER TABLE "repair_tickets" ADD CONSTRAINT "repair_tickets_handed_over_by_employee_id_fkey"
  FOREIGN KEY ("handed_over_by_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "repair_tickets" ADD CONSTRAINT "repair_tickets_handed_over_department_id_fkey"
  FOREIGN KEY ("handed_over_department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
