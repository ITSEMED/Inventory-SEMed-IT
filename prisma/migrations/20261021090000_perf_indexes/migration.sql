-- ช่วง 6 ของผลตรวจ docs/audit-2569-10-20.md: FK vendor_id ไม่มี index 8 ตาราง (หน้า /vendors + กันลบร้าน),
-- audit_logs ค้นตาม entity+ref/id, คิวคำร้องตามช่องรับงาน, ฯลฯ — ตารางเล็กทั้งหมด (ใหญ่สุด ~2.4k แถว ณ 2569-10-21)
-- จึงสร้างแบบปกติใน migration เดียว ไม่ต้อง CONCURRENTLY

-- CreateIndex
CREATE INDEX IF NOT EXISTS "assets_vendor_id_idx" ON "assets"("vendor_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ups_battery_replacements_vendor_id_idx" ON "ups_battery_replacements"("vendor_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "printer_toner_replacements_vendor_id_idx" ON "printer_toner_replacements"("vendor_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "asset_components_vendor_id_idx" ON "asset_components"("vendor_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "asset_movements_to_employee_idx" ON "asset_movements"("to_employee");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "asset_movements_from_employee_idx" ON "asset_movements"("from_employee");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "asset_loans_status_end_date_idx" ON "asset_loans"("status", "end_date");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "repair_tickets_vendor_id_idx" ON "repair_tickets"("vendor_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "maintenance_visits_vendor_id_idx" ON "maintenance_visits"("vendor_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "repair_requests_stream_id_status_deleted_at_idx" ON "repair_requests"("stream_id", "status", "deleted_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "audit_logs_entity_entity_ref_created_at_idx" ON "audit_logs"("entity", "entity_ref", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "audit_logs_entity_entity_id_created_at_idx" ON "audit_logs"("entity", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "pm_schedules_asset_id_status_idx" ON "pm_schedules"("asset_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "stock_transactions_vendor_id_idx" ON "stock_transactions"("vendor_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "stock_transactions_department_id_idx" ON "stock_transactions"("department_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "stock_transactions_employee_id_idx" ON "stock_transactions"("employee_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "expenses_vendor_id_idx" ON "expenses"("vendor_id");

