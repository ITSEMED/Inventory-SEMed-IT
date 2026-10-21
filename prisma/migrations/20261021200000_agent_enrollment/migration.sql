-- อนุมัติก่อนลงทะเบียนเครื่อง Agent ใหม่ (ผลตรวจ 2569-10-20 ช่วง 9)
-- แถวเดิมทั้งหมดได้ค่าเริ่มต้น 'approved' — เครื่องใหม่ถูกสร้างเป็น 'pending' จากโค้ด (src/lib/agent-computers/enrollment.ts)
ALTER TABLE "agent_devices" ADD COLUMN "enrollment_status" VARCHAR(10) NOT NULL DEFAULT 'approved';
ALTER TABLE "agent_devices" ADD COLUMN "enrollment_decided_at" TIMESTAMP(3);
ALTER TABLE "agent_devices" ADD COLUMN "enrollment_decided_by" VARCHAR(255);
