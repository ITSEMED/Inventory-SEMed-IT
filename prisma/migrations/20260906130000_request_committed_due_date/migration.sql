-- วันที่โปรแกรมเมอร์ประเมิน+ยืนยันเองว่าจะแก้เสร็จ (เฉพาะคำร้องที่ไม่ใช่ it_support)
-- คนละตัวกับ SLA ตอบรับ/แก้เสร็จที่ตั้งไว้ล่วงหน้าต่อ stream — nullable ล้วน ไม่แตะแถวเดิม
ALTER TABLE "repair_requests" ADD COLUMN "committed_due_date" DATE;
