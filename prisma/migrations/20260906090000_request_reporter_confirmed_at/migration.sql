-- ผู้แจ้งกดยืนยันเองจากหน้าติดตาม (/track/<token>) ว่าใช้งานได้แล้ว
-- เป็นสัญญาณให้ทีมเห็น ไม่ใช่การปิดใบ (ดู docs/adr/0011-reporter-confirms-but-never-closes.md)
-- nullable ล้วน ไม่มี default ไม่แตะแถวเดิมเลย
ALTER TABLE "repair_requests" ADD COLUMN "reporter_confirmed_at" TIMESTAMP(3);
