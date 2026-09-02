-- วิธีแปลง "ค่าดิบ" เป็น "ค่า KPI" ของแต่ละข้อ
-- ตอนแรกตั้งใจเดาจากลำดับคอลัมน์ แต่ใช้ไม่ได้จริง เพราะลำดับบนกระดาษไม่ตรงกับบทบาทในสูตร
-- (เช่น sheet "การสำรองข้อมูล" วางคอลัมน์ "สำรองข้อมูลทั้งหมด" ไว้ก่อน "ที่สำเร็จ" ซึ่งกลับด้านกับสูตร)
-- จึงต้องระบุบทบาทของแต่ละช่องให้ชัด และให้ผู้ใช้แก้เองได้จากหน้าตั้งค่า
--   ratio = (ตัวตั้ง ÷ ตัวหาร) × 100 · sum = ผลรวมทุกช่อง · input = ใช้ช่องเดียว · auto = มาจากสูตรอัตโนมัติ
ALTER TABLE "kpi_metrics" ADD COLUMN "value_mode" VARCHAR(10) NOT NULL DEFAULT 'ratio';
ALTER TABLE "kpi_metrics" ADD COLUMN "numerator_key" VARCHAR(40);
ALTER TABLE "kpi_metrics" ADD COLUMN "denominator_key" VARCHAR(40);
ALTER TABLE "kpi_metrics" ADD COLUMN "value_key" VARCHAR(40);
