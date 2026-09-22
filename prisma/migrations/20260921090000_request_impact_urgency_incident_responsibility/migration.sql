-- ประเมินร่วมสองแกนของคำร้อง (impact จากผู้แจ้ง × urgency จาก IT) + ทะเบียนเหตุขัดข้อง 4 ช่วงเวลา
-- ตกลงกับผู้ใช้ผ่าน /grill-with-docs เมื่อ 2569-09-21 — เหตุผลเต็มอยู่ที่
--   docs/adr/0018-priority-computed-from-impact-and-spread.md
--   docs/adr/0019-incident-four-timestamps-and-responsibility.md
--
-- ⚠️ เรื่อง updated_at: migration 20260904090000 เตือนไว้ว่าห้าม backfill ด้วย UPDATE เพราะจะเด้ง
--    repair_requests.updated_at ซึ่ง KPI M2 ใช้ประมาณ "เวลาที่หยุดนาฬิกา SLA" (src/lib/kpi/load.ts)
--    ไฟล์นี้มี UPDATE จริง 1 บรรทัด และ **ปลอดภัย** เพราะ updated_at ของ Prisma เป็น @updatedAt ระดับ
--    แอป ไม่ใช่ DB trigger — ตรวจ pg_trigger บน repair_requests แล้วยืนยันว่าไม่มี trigger ใดเลย
--    (UPDATE ที่เขียน SET เฉพาะคอลัมน์ impact จึงไม่แตะ updated_at ของแถวไหนเลย)

-- ── 1) คำร้อง: สองแกนการประเมิน ──────────────────────────────────────────────
ALTER TABLE "repair_requests" ADD COLUMN "impact" "RequestPriority" NOT NULL DEFAULT 'medium';
ALTER TABLE "repair_requests" ADD COLUMN "urgency" "RequestPriority";
ALTER TABLE "repair_requests" ADD COLUMN "urgency_assessed_at" TIMESTAMP(3);
ALTER TABLE "repair_requests" ADD COLUMN "urgency_assessed_by_email" VARCHAR(120);
ALTER TABLE "repair_requests" ADD COLUMN "priority_changed_at" TIMESTAMP(3);

-- backfill: ค่า priority เดิมของทุกใบคือสิ่งที่ผู้แจ้งเลือก (หรือ IT แก้ทับ) = ใกล้เคียง "ผลกระทบ" ที่สุด
-- urgency คง NULL ไว้ = "ยังไม่มีใครใน IT ประเมินในระบบใหม่" ซึ่งตอนคำนวณตีเป็น medium และตาราง 3x3
-- แถว medium ให้ผลเท่ากับ impact ทุกช่องพอดี → **priority ของทุกใบเก่าไม่ขยับแม้แต่ใบเดียว**
-- และตัวเลข KPI ที่ล็อก/ยื่น QMR ไปแล้วจึงไม่เปลี่ยน
UPDATE "repair_requests" SET "impact" = "priority";

-- ── 2) เหตุขัดข้อง: เวลากู้สถานการณ์ + ความรับผิดชอบ ─────────────────────────
CREATE TYPE "IncidentResponsibility" AS ENUM ('internal', 'external', 'undetermined');

ALTER TABLE "system_incidents" ADD COLUMN "mitigated_at" TIMESTAMP(3);
ALTER TABLE "system_incidents" ADD COLUMN "responsibility" "IncidentResponsibility" NOT NULL DEFAULT 'undetermined';
