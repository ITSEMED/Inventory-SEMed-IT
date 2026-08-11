-- ผลการซ่อมแบบมีโครงสร้าง (RepairTicket.outcome) — เดิม resolution เป็น free text ล้วน กรองรายงาน
-- "เครื่องที่ซ่อมไม่ได้/ชำรุดถาวรทั้งหมดในช่วงนี้" ไม่ได้ ต้องอ่านทีละใบ เพิ่ม enum ให้เลือกแทนพิมพ์
--
-- resolution เดิมยังอยู่เป็นรายละเอียดข้อความเสริม ไม่ได้ถูกแทนที่ — คอลัมน์นี้ nullable ของเก่าจึงไม่ต้อง backfill
CREATE TYPE "RepairOutcome" AS ENUM ('repaired', 'unrepairable', 'claimed_replaced', 'returned_unfixed');

ALTER TABLE "repair_tickets" ADD COLUMN "outcome" "RepairOutcome";
