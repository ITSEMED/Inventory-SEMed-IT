-- ประกาศด่วนของจอประชาสัมพันธ์ (ชุด B) — ทับทุกอย่างบนจอปลายทางช่วง starts_at..ends_at (null = จนกดปิด)
CREATE TABLE "signage_broadcasts" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "doc" JSONB,
    "media_id" INTEGER,
    "target_mode" VARCHAR(8) NOT NULL,
    "site_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "screen_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3),
    "ended_at" TIMESTAMP(3),
    "created_by_email" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signage_broadcasts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "signage_broadcasts_ended_at_starts_at_idx" ON "signage_broadcasts"("ended_at", "starts_at");

ALTER TABLE "signage_broadcasts" ADD CONSTRAINT "signage_broadcasts_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "signage_media"("id") ON DELETE SET NULL ON UPDATE CASCADE;
