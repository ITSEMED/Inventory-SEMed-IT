-- ช่องรับงานใหม่: แจ้งปัญหาระบบ รปภ/แม่บ้าน/ยานพาหนะ (code "facility", เลขที่ใบ FAC-YYYYMMDD-NNNN)
-- ขั้นตอนงานแบบเดียวกับ HIS/CRM (PROGRAMMER_STREAM_CODES ใน src/lib/programmer-workflow.ts)
-- SLA เท่ากับ HIS/CRM ไว้ก่อน (ตอบรับ 60/120/180 · แก้เสร็จ 480/960/3360 นาที) — ผู้รับผิดชอบเว้นว่าง
-- ให้ผู้ใช้ตั้งเองที่ /settings/service-desk (ผู้ใช้สั่ง 2569-10-19)
-- ไม่อยู่ใน KPI P1 (kpi_metrics.stream_codes ของ p1_ack_sla ยังเป็น his, crm)
INSERT INTO "request_streams" (
  "code", "name", "prefix", "accent",
  "sla_resolve_minutes", "sla_respond_minutes",
  "collect_rating", "is_system", "sort_order", "active", "updated_at"
)
SELECT
  'facility', 'แจ้งปัญหาระบบ รปภ/แม่บ้าน/ยานพาหนะ', 'FAC', 'neutral',
  '{"high":480,"medium":960,"low":3360}'::jsonb, '{"high":60,"medium":120,"low":180}'::jsonb,
  true, false, 3, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "request_streams" WHERE "code" = 'facility');
