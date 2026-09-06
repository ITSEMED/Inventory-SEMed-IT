-- ช่วงเวลาที่นาฬิกา SLA ของคำร้องหยุดเดิน (ตอนนี้มีเหตุเดียว: สถานะ "รออะไหล่")
-- ตารางใหม่ล้วน ไม่แตะข้อมูล/คอลัมน์เดิมเลย จึงไม่มีผลย้อนหลังกับ updated_at ของ repair_requests
-- (ตัวแปรที่นาฬิกา SLA เคยคำนวณสดจากมัน — ดู scripts/capture-m2-golden.ts)
CREATE TABLE "repair_request_pauses" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ended_at" TIMESTAMP(3),
    "reason" VARCHAR(60) NOT NULL DEFAULT 'waiting_parts',
    "note" TEXT,
    "by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repair_request_pauses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "repair_request_pauses_request_id_started_at_idx" ON "repair_request_pauses"("request_id", "started_at");

ALTER TABLE "repair_request_pauses" ADD CONSTRAINT "repair_request_pauses_request_id_fkey"
    FOREIGN KEY ("request_id") REFERENCES "repair_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
