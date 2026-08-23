-- เก็บเลขบัตรประชาชน "ต้นทาง" ไว้ที่ทะเบียนพนักงานด้วย (นอกจาก snapshot ต่อใบใน access_requests เดิม)
-- เพื่อให้ใบขอ/แก้ไข/ยกเลิกสิทธิ์ครั้งถัดไปของคนเดิมดึงมาเติมให้อัตโนมัติ (ตกลงกับผู้ใช้ 2569-08-23)
ALTER TABLE "employees" ADD COLUMN "national_id_enc" TEXT;
ALTER TABLE "employees" ADD COLUMN "national_id_last4" VARCHAR(4);

-- แบ็กฟิลจากใบขอสิทธิ์/แก้ไขสิทธิ์ที่อนุมัติครบแล้วล่าสุดของแต่ละคน — ค่าเข้ารหัสด้วยคีย์เดียวกัน
-- (ENCRYPTION_KEY) จึงคัดลอก ciphertext ตรง ๆ ได้เลยไม่ต้อง decrypt/encrypt ใหม่
UPDATE "employees" e
SET "national_id_enc" = sub.national_id_enc,
    "national_id_last4" = sub.national_id_last4
FROM (
  SELECT DISTINCT ON (employee_id) employee_id, national_id_enc, national_id_last4
  FROM "access_requests"
  WHERE employee_id IS NOT NULL AND kind IN ('grant', 'modify') AND status = 'completed' AND national_id_enc IS NOT NULL
  ORDER BY employee_id, completed_at DESC
) sub
WHERE e.id = sub.employee_id AND e.national_id_enc IS NULL;
