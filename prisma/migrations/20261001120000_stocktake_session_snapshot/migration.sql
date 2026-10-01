-- ภาพนิ่งตอนปิดรอบตรวจนับ (nullable ไม่แตะข้อมูลเดิม)
ALTER TABLE "stocktake_sessions" ADD COLUMN "snapshot" JSONB;
