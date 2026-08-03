-- ย้ายข้อมูลตามการเปลี่ยนสถานะคำร้อง + เปิดทางให้จ่ายของบางส่วนในคำขอเบิก

-- 1) คำร้องที่ค้าง "รอข้อมูลผู้แจ้ง" → "กำลังตรวจสอบ"
-- เลือก reviewing ไม่ใช่ waiting_parts เพราะสาเหตุที่พักไว้เดิมคือรอคนตอบ ไม่ใช่รออะไหล่
UPDATE "repair_requests" SET "status" = 'reviewing' WHERE "status" = 'on_hold';

-- 2) คำร้องที่แปลงเป็นใบซ่อมแล้ว (converted) เดิมถูกปั๊ม closed_at ทันทีที่กดแปลง
-- ตอนนี้ converted แปลว่า "ส่งซ่อมอยู่" = ยังไม่จบ closed_at ต้องว่างจนกว่าใบซ่อมจะคืนของ
-- ใบที่ซ่อมจบไปแล้ว (returned/cancelled) ให้ปิดคำร้องตามให้ครบ ที่เหลือเคลียร์ closed_at ทิ้ง
UPDATE "repair_requests" r
SET "status" = 'closed'
FROM "repair_tickets" t
WHERE r."converted_ticket_id" = t."id"
  AND r."status" = 'converted'
  AND t."status" IN ('returned', 'cancelled');

UPDATE "repair_requests" SET "closed_at" = NULL WHERE "status" = 'converted';

-- 3) คำขอเบิก: จำนวนที่จ่ายไปแล้วต่อบรรทัด (รองรับจ่ายบางส่วน)
ALTER TABLE "procurement_request_items" ADD COLUMN "issued_qty" INTEGER NOT NULL DEFAULT 0;

-- แถวเดิมที่จ่ายแล้วถือว่าจ่ายเต็มจำนวน — เดิมโค้ดตัดสต็อกเต็ม quantity เสมอ
UPDATE "procurement_request_items" SET "issued_qty" = "quantity" WHERE "status" = 'issued';
