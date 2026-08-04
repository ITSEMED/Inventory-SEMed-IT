-- เพิ่ม index บน deleted_at ให้ procurement_requests เทียบเท่า repair_requests
-- รองรับ query ถังขยะ (WHERE deleted_at IS NOT NULL) ซึ่งไม่ได้ใช้ partial index
-- procurement_requests_active_idx เดิม (WHERE deleted_at IS NULL) เพราะเงื่อนไขตรงข้ามกัน
CREATE INDEX IF NOT EXISTS "procurement_requests_deleted_at_idx" ON "procurement_requests"("deleted_at");
