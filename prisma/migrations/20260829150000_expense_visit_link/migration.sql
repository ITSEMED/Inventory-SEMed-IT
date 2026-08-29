-- ผูกใบเบิกจ่าย (Expense) กับใบช่างเข้าซ่อมบำรุง on-site (MaintenanceVisit) — ออปชัน ไม่บังคับ
-- ใช้กันปุ่ม "สร้างใบเบิกจ่ายจาก visit นี้" ถูกกดซ้ำแล้วได้ Expense ซ้ำสองใบเงียบๆ
ALTER TABLE "expenses" ADD COLUMN "visit_id" INTEGER;
CREATE INDEX "expenses_visit_id_idx" ON "expenses"("visit_id");
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "maintenance_visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;
