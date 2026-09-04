-- โมดูลโครงการงบประมาณ: deleteBudgetProject เดิมเป็น hard delete จริง (prisma.delete) ไม่มีถังขยะ
-- ให้กู้คืน กดลบครั้งเดียวโครงการ+กิจกรรม+ผลงานรายสัปดาห์ทั้งปี+ปัญหา+คำขอแก้ไข หายพร้อมกันหมด
-- (cascade) — เพิ่ม deleted_at ให้ตรงแพทเทิร์นเดียวกับ design_requests/repair_requests
ALTER TABLE "budget_projects" ADD COLUMN "deleted_at" TIMESTAMP(3);

CREATE INDEX "budget_projects_deleted_at_idx" ON "budget_projects"("deleted_at");
