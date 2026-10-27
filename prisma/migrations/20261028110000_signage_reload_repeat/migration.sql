-- ปุ่ม "สั่งรีโหลดจอ": เวลาที่สั่งล่าสุด (จอเทียบกับค่าที่จำไว้ ต่างกัน = รีโหลดหน้าเล่นหนึ่งครั้ง)
ALTER TABLE "signage_screens" ADD COLUMN "reload_requested_at" TIMESTAMP(3);

-- คลิปเล่นซ้ำกี่รอบก่อนไปสื่อชิ้นถัดไป (1 = เล่นรอบเดียว)
ALTER TABLE "signage_media" ADD COLUMN "repeat_count" INTEGER NOT NULL DEFAULT 1;
