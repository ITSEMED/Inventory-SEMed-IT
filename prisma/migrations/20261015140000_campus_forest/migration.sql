-- ชนิดของวางรอบแคมปัส "ป่า" (forest — ไม้ใหญ่ ไม้พุ่ม เฟิร์น ขอนไม้ หิน วาดใน scene/campus-env.ts) — ผู้ใช้สั่ง 2569-10-14 ให้เปลี่ยนสองผืนเป็นป่า:
--   id 33 สนามหญ้าทางเหนือของอาคาร 123 (38 × 20 ม.) และ id 32 ที่รกร้างระหว่างอาคาร 115 กับลานจอดเหนือ (33.5 × 40 ม.)
-- แก้เฉพาะแถวที่ยังเป็นชนิดเดิม (ถ้าผู้ใช้ลบหรือเปลี่ยนไปแล้ว จะไม่ตรงเงื่อนไข จึงไม่ถูกแตะ) · ขนาดและตำแหน่งคงเดิม ผู้ใช้ปรับต่อเองได้จากโหมดแก้ไข
UPDATE "campus_props" SET "type" = 'forest', "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 33 AND "type" = 'lawn';
UPDATE "campus_props" SET "type" = 'forest', "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 32 AND "type" = 'wild';
