-- เพิ่ม target_scope ให้ KpiMetric — "period" (ค่าเริ่มต้น ตัดสินทุกงวดแยกกันเหมือนเดิม) หรือ
-- "year" (ตัดสินเฉพาะยอดรวมทั้งปี ใช้กับ KPI ที่เป้าบนกระดาษเป็น "ต่อปี" แต่บันทึกผลรายเดือน)
-- ค่าเริ่มต้น "period" ทำให้ KPI ทุกตัวที่มีอยู่แล้วพฤติกรรมไม่เปลี่ยนเลย
ALTER TABLE "kpi_metrics" ADD COLUMN "target_scope" VARCHAR(10) NOT NULL DEFAULT 'period';
