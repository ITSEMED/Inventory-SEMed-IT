-- ภาพหน้าจอจริงของจอประชาสัมพันธ์ (ชุด D): ภาพล่าสุดภาพเดียวต่อจอ
ALTER TABLE "signage_screens"
  ADD COLUMN "shot_at" TIMESTAMP(3),
  ADD COLUMN "shot_status" VARCHAR(16),
  ADD COLUMN "shot_path" TEXT,
  ADD COLUMN "shot_requested_at" TIMESTAMP(3);
