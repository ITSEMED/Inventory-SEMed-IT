-- โมดูล KPI (ใบบันทึก KPI ตามฟอร์ม ISO FM-MR-16-1) + ทะเบียนเหตุขัดข้องระบบ + วันหยุดองค์กร
-- ออกแบบร่วมกับผู้ใช้ 2569-09-02 — ดูเหตุผลรายข้อใน CLAUDE.md และคอมเมนต์ใน schema.prisma
-- นิยาม KPI เก็บเป็น "ข้อมูล" ไม่ใช่โค้ด เพื่อให้เพิ่ม/แก้เองได้จากหน้าเว็บโดยไม่ต้อง deploy

CREATE TYPE "KpiCadence" AS ENUM ('monthly', 'quarterly', 'yearly');
CREATE TYPE "KpiDirection" AS ENUM ('higher', 'lower');
CREATE TYPE "IncidentCategory" AS ENUM ('network', 'server', 'cloud');

-- นิยาม KPI หนึ่งข้อ = หนึ่ง sheet ในไฟล์ FM-MR-16-1
-- effective_from/to ระดับเดือน เพราะปี 2569 มี KPI สองชุดในปีเดียว (ชุดเก่าถึง ส.ค. · ชุดใหม่ตั้งแต่ ก.ย.)
CREATE TABLE "kpi_metrics" (
  "id" SERIAL NOT NULL,
  "key" VARCHAR(60) NOT NULL,
  "name" VARCHAR(200) NOT NULL,
  "role" VARCHAR(30) NOT NULL DEFAULT 'support',
  "cadence" "KpiCadence" NOT NULL DEFAULT 'monthly',
  "effective_from_year" INTEGER,
  "effective_from_month" INTEGER,
  "effective_to_year" INTEGER,
  "effective_to_month" INTEGER,
  "objective" TEXT,
  "indicator" TEXT,
  "formula" TEXT,
  "target_text" TEXT,
  "target_value" DECIMAL(12,2),
  "direction" "KpiDirection" NOT NULL DEFAULT 'higher',
  "unit" VARCHAR(20) NOT NULL DEFAULT 'percent',
  "auto_source_key" VARCHAR(60),
  "verifier_name" VARCHAR(120),
  "approver_name" VARCHAR(120),
  "approver_title" VARCHAR(120),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "kpi_metrics_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kpi_metrics_key_key" ON "kpi_metrics"("key");

-- คอลัมน์ย่อยใต้หัว "ค่าข้อมูลที่ใช้คำนวณ" บนฟอร์ม (สูงสุด 3 ช่องต่อ KPI)
CREATE TABLE "kpi_metric_inputs" (
  "id" SERIAL NOT NULL,
  "metric_id" INTEGER NOT NULL,
  "key" VARCHAR(40) NOT NULL,
  "label" VARCHAR(120) NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "kpi_metric_inputs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kpi_metric_inputs_metric_id_key_key" ON "kpi_metric_inputs"("metric_id", "key");

-- ค่าดิบหนึ่งช่องของหนึ่งรอบ — ผูกกับ (ปี, เดือน) ที่ผู้ใช้เลือก ไม่ใช่วันที่กรอก จึงกรอกย้อนหลังได้เสมอ
-- period_month: 1-12 รายเดือน · 1-4 รายไตรมาส · 0 รายปี
CREATE TABLE "kpi_entries" (
  "id" SERIAL NOT NULL,
  "metric_id" INTEGER NOT NULL,
  "period_year" INTEGER NOT NULL,
  "period_month" INTEGER NOT NULL,
  "input_key" VARCHAR(40) NOT NULL,
  "value_num" DECIMAL(14,2) NOT NULL,
  "updated_by_email" VARCHAR(120),
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "kpi_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kpi_entries_metric_id_period_year_period_month_input_key_key"
  ON "kpi_entries"("metric_id", "period_year", "period_month", "input_key");
CREATE INDEX "kpi_entries_period_year_period_month_idx" ON "kpi_entries"("period_year", "period_month");

-- ช่องฝั่งขวาของฟอร์มที่ ISO บังคับกรอกเมื่อ KPI ไม่ถึงเป้า (สาเหตุราก/การแก้ไข/ผู้รับผิดชอบ/สถานะ)
CREATE TABLE "kpi_period_notes" (
  "id" SERIAL NOT NULL,
  "metric_id" INTEGER NOT NULL,
  "period_year" INTEGER NOT NULL,
  "period_month" INTEGER NOT NULL,
  "verifier_name" VARCHAR(120),
  "root_cause" TEXT,
  "corrective_action" TEXT,
  "owner" VARCHAR(120),
  "due_date" DATE,
  "fix_status" VARCHAR(60),
  "remark" TEXT,
  "updated_by_email" VARCHAR(120),
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "kpi_period_notes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kpi_period_notes_metric_id_period_year_period_month_key"
  ON "kpi_period_notes"("metric_id", "period_year", "period_month");

-- ล็อกรอบเมื่อ "ส่งรายงานแล้ว" พร้อม snapshot ค่าที่รายงานจริง
-- จำเป็นเพราะฐาน KPI คือคำร้องที่ "แจ้งเข้ามาในเดือนนั้น" — งานที่ยังไม่ปิดตอนกรอกอาจปิดทีหลัง
-- ทำให้ค่าคำนวณสดเปลี่ยนไปจากใบที่เซ็นส่ง QMR แล้ว
CREATE TABLE "kpi_period_locks" (
  "id" SERIAL NOT NULL,
  "metric_id" INTEGER NOT NULL,
  "period_year" INTEGER NOT NULL,
  "period_month" INTEGER NOT NULL,
  "snapshot_json" JSONB NOT NULL,
  "locked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_by_email" VARCHAR(120),
  "unlocked_at" TIMESTAMP(3),
  "unlocked_by_email" VARCHAR(120),
  "unlock_reason" TEXT,
  CONSTRAINT "kpi_period_locks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kpi_period_locks_metric_id_period_year_period_month_key"
  ON "kpi_period_locks"("metric_id", "period_year", "period_month");

-- ทะเบียนเหตุขัดข้องระบบส่วนกลาง — ต้นทางของ KPI M3 และเป็นประวัติ downtime ขององค์กรในตัวเอง
-- เก็บ 3 เวลาแยกกันเพื่อแยก "ช่วงที่ IT คุมได้" ออกจาก "ช่วงที่รอผู้ให้บริการ"
CREATE TABLE "system_incidents" (
  "id" SERIAL NOT NULL,
  "category" "IncidentCategory" NOT NULL,
  "detected_at" TIMESTAMP(3) NOT NULL,
  "action_started_at" TIMESTAMP(3),
  "restored_at" TIMESTAMP(3),
  "title" VARCHAR(200) NOT NULL,
  "cause" TEXT,
  "note" TEXT,
  "vendor_id" INTEGER,
  "repair_request_id" INTEGER,
  "repair_ticket_id" INTEGER,
  "created_by_email" VARCHAR(120),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "system_incidents_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "system_incidents_detected_at_idx" ON "system_incidents"("detected_at");
CREATE INDEX "system_incidents_vendor_id_idx" ON "system_incidents"("vendor_id");

-- วันหยุดขององค์กร — ใช้ทั้งระบบ (นาฬิกาเวลาทำการของ SLA คำร้อง + KPI)
-- องค์กรนี้เลื่อนวันหยุดเองได้ ไม่ตรงปฏิทินราชการเสมอไป จึงต้องกรอกเอง ห้าม hardcode ในโค้ด
CREATE TABLE "org_holidays" (
  "id" SERIAL NOT NULL,
  "date" DATE NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "org_holidays_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "org_holidays_date_key" ON "org_holidays"("date");

-- ── Foreign keys ──
ALTER TABLE "kpi_metric_inputs" ADD CONSTRAINT "kpi_metric_inputs_metric_id_fkey"
  FOREIGN KEY ("metric_id") REFERENCES "kpi_metrics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kpi_entries" ADD CONSTRAINT "kpi_entries_metric_id_fkey"
  FOREIGN KEY ("metric_id") REFERENCES "kpi_metrics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kpi_period_notes" ADD CONSTRAINT "kpi_period_notes_metric_id_fkey"
  FOREIGN KEY ("metric_id") REFERENCES "kpi_metrics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kpi_period_locks" ADD CONSTRAINT "kpi_period_locks_metric_id_fkey"
  FOREIGN KEY ("metric_id") REFERENCES "kpi_metrics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "system_incidents" ADD CONSTRAINT "system_incidents_vendor_id_fkey"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "system_incidents" ADD CONSTRAINT "system_incidents_repair_request_id_fkey"
  FOREIGN KEY ("repair_request_id") REFERENCES "repair_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "system_incidents" ADD CONSTRAINT "system_incidents_repair_ticket_id_fkey"
  FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
