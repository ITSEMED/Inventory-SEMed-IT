-- Performance indexes: created_at sorts on big tables + soft-delete partial + filter/FK indexes
-- (plain CREATE INDEX; tables are small so brief lock is fine — no CONCURRENTLY inside migrate deploy txn)

-- created_at sorts (dashboard/movements/repairs/logs)
CREATE INDEX "asset_movements_created_at_idx" ON "asset_movements"("created_at");
CREATE INDEX "stock_transactions_created_at_idx" ON "stock_transactions"("created_at");
CREATE INDEX "repair_tickets_status_created_at_idx" ON "repair_tickets"("status", "created_at");
CREATE INDEX "audit_logs_entity_created_at_idx" ON "audit_logs"("entity", "created_at");

-- filter / FK indexes
CREATE INDEX "software_licenses_department_id_idx" ON "software_licenses"("department_id");
CREATE INDEX "employees_department_id_idx" ON "employees"("department_id");
CREATE INDEX "asset_inspections_fiscal_year_idx" ON "asset_inspections"("fiscal_year");

-- partial indexes for soft-delete active rows (not expressible in schema.prisma; intentional)
CREATE INDEX "maintenance_visits_active_idx" ON "maintenance_visits"("visit_date") WHERE deleted_at IS NULL;
CREATE INDEX "repair_requests_active_idx" ON "repair_requests"("created_at") WHERE deleted_at IS NULL;
CREATE INDEX "procurement_requests_active_idx" ON "procurement_requests"("created_at") WHERE deleted_at IS NULL;
