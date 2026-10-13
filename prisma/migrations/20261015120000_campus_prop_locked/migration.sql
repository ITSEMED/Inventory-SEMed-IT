-- ล็อกของวางรอบแคมปัส: ชิ้นที่ล็อกกดเลือกและลากในฉากไม่ได้ (พื้น ถนน รั้ว ที่วางเสร็จแล้ว) ปลดล็อกจากรายการ
ALTER TABLE "campus_props" ADD COLUMN "locked" BOOLEAN NOT NULL DEFAULT false;
