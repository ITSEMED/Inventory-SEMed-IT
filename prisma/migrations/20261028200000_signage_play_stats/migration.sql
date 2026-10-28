-- ยอดการเล่นจริงรายชั่วโมงของจอประชาสัมพันธ์ (ชุด C รายงานการออกอากาศ) + ชุดที่รับแล้ว (กันส่งซ้ำ)
-- เพิ่มตารางอย่างเดียว ไม่แตะตารางเดิม
CREATE TABLE "signage_play_stats" (
    "id" SERIAL NOT NULL,
    "day" DATE NOT NULL,
    "hour" SMALLINT NOT NULL,
    "screen_id" INTEGER NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "ref_id" INTEGER NOT NULL DEFAULT 0,
    "plays" INTEGER NOT NULL DEFAULT 0,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signage_play_stats_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "signage_play_batches" (
    "screen_id" INTEGER NOT NULL,
    "batch_id" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signage_play_batches_pkey" PRIMARY KEY ("screen_id","batch_id")
);

CREATE UNIQUE INDEX "signage_play_stats_day_hour_screen_id_kind_ref_id_key" ON "signage_play_stats"("day", "hour", "screen_id", "kind", "ref_id");

CREATE INDEX "signage_play_stats_day_idx" ON "signage_play_stats"("day");

CREATE INDEX "signage_play_batches_created_at_idx" ON "signage_play_batches"("created_at");

ALTER TABLE "signage_play_stats" ADD CONSTRAINT "signage_play_stats_screen_id_fkey" FOREIGN KEY ("screen_id") REFERENCES "signage_screens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "signage_play_batches" ADD CONSTRAINT "signage_play_batches_screen_id_fkey" FOREIGN KEY ("screen_id") REFERENCES "signage_screens"("id") ON DELETE CASCADE ON UPDATE CASCADE;
