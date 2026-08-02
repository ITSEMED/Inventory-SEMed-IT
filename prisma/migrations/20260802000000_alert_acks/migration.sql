-- ชั้นกลบการแจ้งเตือน (รับทราบ/พักไว้) — additive ล้วน ไม่มี FK ไม่แตะตารางเดิม
--
-- หมายเหตุ: `prisma migrate diff` พ่น DROP INDEX "repair_requests_deleted_at_idx"
-- และ ALTER "ups_batteries"."installed_date" SET DEFAULT ออกมาด้วย — เป็น drift ที่มีอยู่ก่อนแล้ว
-- ไม่เกี่ยวกับงานนี้ จงใจไม่รวมไว้ (ดูกฎ "เจอ DROP ให้หยุด" ในแผน) ให้แก้แยกเมื่อได้ประเมินผลกระทบแล้ว

-- CreateTable
CREATE TABLE "alert_acks" (
    "id" SERIAL NOT NULL,
    "alert_key" VARCHAR(120) NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "condition_hash" VARCHAR(64) NOT NULL,
    "snooze_until" TIMESTAMP(3),
    "reason" VARCHAR(300),
    "acked_by_email" VARCHAR(120),
    "acked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_acks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "alert_acks_alert_key_key" ON "alert_acks"("alert_key");

-- CreateIndex
CREATE INDEX "alert_acks_category_idx" ON "alert_acks"("category");

-- CreateIndex
CREATE INDEX "alert_acks_snooze_until_idx" ON "alert_acks"("snooze_until");

