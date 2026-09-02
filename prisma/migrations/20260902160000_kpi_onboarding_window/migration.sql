-- เกณฑ์ "ทันเวลา" ของ M1 (onboarding_ontime) เป็นวันทำการ — null = ค่าเริ่มต้น 1 วันทำการ
-- แก้ได้เองผ่านหน้า /kpi/[metricKey] (kpi:admin) โดยไม่ต้องแก้โค้ด
ALTER TABLE "kpi_metrics" ADD COLUMN "onboarding_window_days" INTEGER;
