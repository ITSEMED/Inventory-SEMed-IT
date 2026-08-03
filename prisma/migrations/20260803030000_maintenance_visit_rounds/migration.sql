-- ช่างเข้าหน้างาน: 1 ใบงาน = หลายรอบ (งาน 3 วัน ช่างคนละคน = 3 รอบ)
--
-- เดิมใบงานมี "วันที่เข้า" ช่องเดียว และเก็บช่างไว้ในตารางลายเซ็นซึ่งรู้แค่ว่าใครเซ็นตอนกี่โมง
-- ไม่รู้ว่ามาวันไหน เข้า-ออกกี่โมง และทำไมวันนั้นถึงไม่จบ
--
-- ⚠️ ไฟล์นี้ย้ายข้อมูลจริง — ควร snapshot ก่อน deploy
-- ตาราง maintenance_signers ไม่ถูกลบโดยตั้งใจ เพื่อให้ย้อนกลับได้ถ้าพบปัญหาหลัง deploy

CREATE TYPE "MaintenanceRoundOutcome" AS ENUM ('done', 'hold');
CREATE TYPE "MaintenanceHoldReason" AS ENUM ('parts', 'owner', 'scope', 'other');

CREATE TABLE "maintenance_visit_rounds" (
    "id" SERIAL NOT NULL,
    "visit_id" INTEGER NOT NULL,
    "round_no" INTEGER NOT NULL,
    "visit_date" DATE NOT NULL,
    "scheduled_time" VARCHAR(5),
    "start_time" VARCHAR(5),
    "end_time" VARCHAR(5),
    "technician_name" VARCHAR(100),
    "outcome" "MaintenanceRoundOutcome" NOT NULL DEFAULT 'hold',
    "hold_reason" "MaintenanceHoldReason",
    "hold_note" VARCHAR(300),
    "note" VARCHAR(300),
    "signature_path" TEXT,
    "signed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "maintenance_visit_rounds_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "maintenance_visit_rounds_visit_id_idx" ON "maintenance_visit_rounds"("visit_id");
CREATE INDEX "maintenance_visit_rounds_visit_date_idx" ON "maintenance_visit_rounds"("visit_date");

ALTER TABLE "maintenance_visit_rounds"
  ADD CONSTRAINT "maintenance_visit_rounds_visit_id_fkey"
  FOREIGN KEY ("visit_id") REFERENCES "maintenance_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── ย้ายข้อมูล ──────────────────────────────────────────────────────────────

-- 1) ลายเซ็นเดิม 1 ใบ = 1 รอบ (ช่างคนหนึ่งมาครั้งหนึ่ง)
-- signed_at เก็บเป็น timestamp UTC → แปลงเป็นวันตามเวลาไทยก่อน ไม่งั้นงานที่เซ็นตอนเย็น
-- จะถูกนับเป็นวันถัดไป (ไทย +7 ชม.) เวลาเข้า-ออกจริงไม่มีข้อมูล ปล่อยว่าง ห้ามเดา
INSERT INTO "maintenance_visit_rounds"
  ("visit_id", "round_no", "visit_date", "technician_name", "note", "signature_path", "signed_at", "created_at", "updated_at")
SELECT
  s."visit_id", 0,
  (s."signed_at" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Bangkok')::date,
  s."technician_name", s."note", s."signature_path", s."signed_at", s."signed_at", s."signed_at"
FROM "maintenance_signers" s;

-- 2) ใบไหนไม่มีรอบตรงกับวันนัดเดิม → สร้างรอบจากวันนัด กันวันนัดแรกหายไป
-- (รวมใบที่อยู่ในถังขยะด้วย เพื่อให้กู้คืนแล้วข้อมูลยังครบ)
INSERT INTO "maintenance_visit_rounds"
  ("visit_id", "round_no", "visit_date", "technician_name", "created_at", "updated_at")
SELECT v."id", 0, v."visit_date", v."technician_name", v."created_at", v."created_at"
FROM "maintenance_visits" v
WHERE NOT EXISTS (
  SELECT 1 FROM "maintenance_visit_rounds" r
  WHERE r."visit_id" = v."id" AND r."visit_date" = v."visit_date"
);

-- 3) เลขรอบเรียงตามวันจริง (ไม่ใช่ลำดับที่คีย์เข้าระบบ)
UPDATE "maintenance_visit_rounds" r
SET "round_no" = x.rn
FROM (
  SELECT "id", row_number() OVER (
    PARTITION BY "visit_id" ORDER BY "visit_date", "signed_at" NULLS FIRST, "id"
  ) AS rn
  FROM "maintenance_visit_rounds"
) x
WHERE r."id" = x."id";

-- 4) ใบที่ปิดงานแล้ว → รอบสุดท้ายคือรอบที่จบงาน ที่เหลือถือว่าค้างต่อ (ค่า default)
UPDATE "maintenance_visit_rounds" r
SET "outcome" = 'done'
WHERE r."id" IN (
  SELECT DISTINCT ON (r2."visit_id") r2."id"
  FROM "maintenance_visit_rounds" r2
  JOIN "maintenance_visits" v ON v."id" = r2."visit_id"
  WHERE v."status" = 'completed'
  ORDER BY r2."visit_id", r2."round_no" DESC
);

-- 5) วันนัดบนหัวใบงาน = วันของรอบแรกเสมอ (ปฏิทินและดัชนียังอ่านคอลัมน์นี้อยู่)
UPDATE "maintenance_visits" v
SET "visit_date" = f."visit_date"
FROM (
  SELECT DISTINCT ON ("visit_id") "visit_id", "visit_date"
  FROM "maintenance_visit_rounds" ORDER BY "visit_id", "round_no"
) f
WHERE v."id" = f."visit_id" AND v."visit_date" <> f."visit_date";

ALTER TABLE "maintenance_visit_rounds"
  ADD CONSTRAINT "maintenance_visit_rounds_visit_id_round_no_key" UNIQUE ("visit_id", "round_no");
