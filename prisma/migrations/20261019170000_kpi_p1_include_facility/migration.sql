-- KPI P1 (p1_ack_sla) นับคำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ (stream facility) รวมกับ HIS/CRM
-- ผู้ใช้สั่ง 2569-10-19: "เป็นการแก้ปัญหาระบบเหมือนกัน"
-- งวดที่ล็อกแล้วใช้ snapshot เดิม (ADR 0013) — มีผลกับงวดที่ยังไม่ล็อกเท่านั้น
UPDATE "kpi_metrics"
SET "stream_codes" = ARRAY['his', 'crm', 'facility']
WHERE "key" = 'p1_ack_sla' AND NOT ('facility' = ANY("stream_codes"));

-- ข้อความวัตถุประสงค์/สูตร — แก้เฉพาะเมื่อยังเป็นข้อความตั้งต้นเดิม (ถ้าแอดมินแก้เองแล้วไม่ทับ)
UPDATE "kpi_metrics"
SET "objective" = 'เพื่อให้ผู้ขอ (HIS/CRM/รปภ-แม่บ้าน-ยานพาหนะ) รู้ว่ามีคนรับเรื่องแล้วภายในเวลาที่เหมาะสม'
WHERE "key" = 'p1_ack_sla' AND "objective" = 'เพื่อให้ผู้ขอ (HIS/CRM) รู้ว่ามีคนรับเรื่องแล้วภายในเวลาที่เหมาะสม';

UPDATE "kpi_metrics"
SET "formula" = REPLACE("formula", 'ตาม stream (his/crm)', 'ตาม stream (his/crm/facility)')
WHERE "key" = 'p1_ack_sla' AND "formula" LIKE '%ตาม stream (his/crm)%';
