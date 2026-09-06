-- ผู้รับเรื่องสำรองต่อประเภทคำร้อง — ใช้ตอนคนหลักไม่อยู่ (บทบาท = รับเรื่อง/สื่อสารกับผู้แจ้ง ไม่ใช่คนแก้แทน)
-- nullable ล้วน ไม่มี default ไม่แตะแถวเดิม
ALTER TABLE "request_streams" ADD COLUMN "backup_assignee_email" VARCHAR(120);
