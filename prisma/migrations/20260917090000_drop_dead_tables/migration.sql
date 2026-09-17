-- ถอดตารางที่ไม่เคยมีที่เขียนเลยตั้งแต่สร้าง (ยืนยันด้วย query จริงว่า 0 แถวก่อน migrate)
-- ดู CLAUDE.md handoff 2569-09-17 (กลุ่ม C ของ vectorized-marinating-thimble.md) — ผู้ใช้ยืนยันให้ถอดทิ้ง
--
-- access_bundles / access_bundle_items: โมเดลสำหรับ "ชุดสิทธิ์ตามตำแหน่ง" ตั้งใจสร้างไว้
-- แต่ไม่เคยมี UI ใดๆ เชื่อมเข้ามาเลย
-- license_installations: ถูกแทนที่ด้วย license_manual_seats + seatSource-based counting
-- (src/lib/software/seat-usage.ts::loadSeatConsumers) มานานแล้ว ไม่มีที่เขียนเลย

DROP TABLE IF EXISTS "access_bundle_items";
DROP TABLE IF EXISTS "access_bundles";
DROP TABLE IF EXISTS "license_installations";
