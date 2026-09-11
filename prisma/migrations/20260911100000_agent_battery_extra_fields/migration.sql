-- ข้อมูลแบตเตอรี่เพิ่มเติม (ความจุ/รอบชาร์จ/เคมีแบต/% ชาร์จปัจจุบัน/สถานะชาร์จ) — nullable ล้วน
-- ไม่มี default ไม่แตะแถวเดิม (แถวเก่าจะเป็น null จนกว่าเครื่องนั้นจะ full-scan รอบถัดไปด้วย agent
-- เวอร์ชันใหม่ที่ดึงค่าพวกนี้)
ALTER TABLE "agent_devices" ADD COLUMN "battery_design_capacity_mwh" INTEGER;
ALTER TABLE "agent_devices" ADD COLUMN "battery_full_charge_capacity_mwh" INTEGER;
ALTER TABLE "agent_devices" ADD COLUMN "battery_cycle_count" INTEGER;
ALTER TABLE "agent_devices" ADD COLUMN "battery_chemistry" VARCHAR(50);
ALTER TABLE "agent_devices" ADD COLUMN "battery_charge_percent" INTEGER;
ALTER TABLE "agent_devices" ADD COLUMN "battery_status" VARCHAR(20);
