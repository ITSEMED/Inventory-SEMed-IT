-- soft-delete ให้คำร้องแจ้งปัญหา — เดิม deleteRequest ลบถาวรทันที
-- ทำให้เรื่องร้องเรียนหายโดยไม่มีร่องรอยว่าใครลบ ตอบผู้ตรวจไม่ได้
-- เขียนแบบ idempotent เพื่อให้รันซ้ำได้และไม่ต้องแตะ prod ล่วงหน้า
ALTER TABLE "repair_requests" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);

-- ทุก query ที่แสดงคำร้องจะกรอง deleted_at IS NULL — index ช่วยให้ไม่ช้าลง
CREATE INDEX IF NOT EXISTS "repair_requests_deleted_at_idx" ON "repair_requests"("deleted_at");
