-- ประเภทคำร้อง (RequestStream) + streamId บน RepairRequest + streamCodes บน KpiMetric
--   + streamCode บน TicketField + completedAt บน BudgetProject (สำหรับ KPI Y1 อัตโนมัติ)
-- ออกแบบร่วมกับผู้ใช้ 2569-09-04 — ดูเหตุผลเต็มใน CLAUDE.md และแผนที่
-- C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md (ฉบับที่ 2)
--
-- ⚠️ กับดักที่ตั้งใจหลีกเลี่ยงในไฟล์นี้ (อย่าย้อนกลับไปทำผิดซ้ำ):
-- (A) backfill stream_id ด้วย DEFAULT ใน DDL เท่านั้น ไม่มี UPDATE เลยสักบรรทัด — ถ้า backfill ผ่าน
--     UPDATE (หรือ Prisma updateMany) จะเด้ง repair_requests.updated_at ของทุกแถว ซึ่ง KPI M2 ใช้
--     ประมาณค่า "เวลาที่หยุดนาฬิกา SLA" จากคอลัมน์นี้ตรงๆ (src/lib/kpi/load.ts:126) การเด้งจะทำให้
--     ตัวเลข M2 ย้อนหลังทั้งปีเพี้ยน รวมเดือนกันยายนที่ส่ง QMR ไปแล้ว
-- (B) ตัวกรอง stream ของ metric m2_ticket_sla ต้องตั้งค่าในไฟล์นี้ไฟล์เดียวกับที่เพิ่มคอลัมน์
--     stream_id ห้ามแยกเป็นคนละ migration — ไม่งั้นมีช่วงเวลาที่ระบบมี stream แล้วแต่ M2 ยังนับปนทุก
--     stream อยู่

-- ── 1) ตารางประเภทคำร้อง ──────────────────────────────────────────────────
CREATE TABLE "request_streams" (
  "id" SERIAL NOT NULL,
  "code" VARCHAR(30) NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "prefix" VARCHAR(6) NOT NULL,
  "accent" VARCHAR(20) NOT NULL DEFAULT 'neutral',
  "default_assignee_email" VARCHAR(120),
  "sla_resolve_minutes" JSONB,
  "sla_respond_minutes" JSONB,
  "sla_default_minutes" INTEGER,
  "collect_rating" BOOLEAN NOT NULL DEFAULT true,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "request_streams_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "request_streams_code_key" ON "request_streams"("code");

-- seed ด้วย id ตายตัว — 1 = ของเดิมทั้งหมด (ต้องเป็น id=1 เพราะ repair_requests.stream_id จะ
-- DEFAULT 1 ในขั้นถัดไป), 2/3 เผื่อไว้ให้ HIS/CRM ตอนเปิดใช้งานจริง (เฟส 2 ค่อยเปิด active)
-- ค่า accent ต้องเป็นคีย์ที่มีอยู่จริงใน ACCENT (src/app/(main)/repairs/requests/shared.ts):
-- neutral | amber | violet | sky | emerald | rose — ห้ามใส่ค่าอื่น (ไม่มีการ validate ที่ DB)
INSERT INTO "request_streams" ("id", "code", "name", "prefix", "accent", "is_system", "sort_order", "active", "updated_at") VALUES
  (1, 'it_support', 'แจ้งปัญหา IT', 'RQ', 'sky', true, 0, true, CURRENT_TIMESTAMP),
  (2, 'his', 'ระบบ HIS', 'HIS', 'violet', false, 1, false, CURRENT_TIMESTAMP),
  (3, 'crm', 'ระบบ CRM', 'CRM', 'amber', false, 2, false, CURRENT_TIMESTAMP);
SELECT setval(pg_get_serial_sequence('"request_streams"', 'id'), (SELECT MAX(id) FROM "request_streams"));

-- ── 2) repair_requests.stream_id — backfill ผ่าน DEFAULT เท่านั้น (กับดัก A) ──────────
ALTER TABLE "repair_requests" ADD COLUMN "stream_id" INTEGER NOT NULL DEFAULT 1
  REFERENCES "request_streams"("id");
CREATE INDEX "repair_requests_stream_id_idx" ON "repair_requests"("stream_id");

-- ── 3) ticket_fields.stream_code — เพิ่มเฉยๆ null = โผล่ทุก stream (แถวเดิมไม่กระทบ) ──
ALTER TABLE "ticket_fields" ADD COLUMN "stream_code" VARCHAR(30);

-- ── 4) kpi_metrics.stream_codes + ตัวกรอง M2 (กับดัก B — อยู่ transaction/ไฟล์เดียวกับข้อ 2) ──
ALTER TABLE "kpi_metrics" ADD COLUMN "stream_codes" TEXT[] NOT NULL DEFAULT '{}';
UPDATE "kpi_metrics" SET "stream_codes" = ARRAY['it_support'] WHERE "key" = 'm2_ticket_sla';

-- ── 5) budget_projects.completed_at — เตรียมไว้สำหรับ KPI Y1 อัตโนมัติ (เฟส 1b) ──────────
-- backfill เป็นค่าประมาณจาก updated_at (ระบบไม่เคยเก็บเวลาปิดโครงการจริงมาก่อน) — คอมเมนต์กำกับไว้
-- ใน schema.prisma แล้วว่าเป็นค่าประมาณ ไม่ใช่ปัญหาแบบเดียวกับ (A) เพราะ budget_projects.updated_at
-- ไม่มี KPI ตัวไหนใช้เป็นตัวแปรอ้างอิงเวลาอื่นอีก (ต่างจาก repair_requests)
ALTER TABLE "budget_projects" ADD COLUMN "completed_at" TIMESTAMP(3);
UPDATE "budget_projects" SET "completed_at" = "updated_at" WHERE "status" = 'done';
