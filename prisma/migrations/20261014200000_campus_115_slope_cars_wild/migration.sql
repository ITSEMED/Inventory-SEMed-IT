-- หน้าอาคาร 115 และที่ดินข้างเคียง ตามที่ผู้ใช้แจ้ง 2569-10-14 — ทุกชิ้นเป็นของวางรอบแคมปัส ลบ ขยับ แก้ได้จากหน้าเว็บ

-- ทางขึ้นลานข้างป้อมยาม: ของจริงเป็นปูนเทลาดขึ้นเฉย ๆ ไม่มีราวเหล็ก (ชนิดใหม่ slope แทน ramp ที่มีราว)
UPDATE "campus_props" SET "type" = 'slope', "x" = 17, "z" = -7.5, "w" = 1.5, "d" = 2.5, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 40 AND "type" = 'ramp';

-- ที่จอดรถข้างป้อมยามก่อนถึงทางขึ้น: Ford Mustang ของเจ้าของบริษัท 1 คัน และ Mini Cooper (ชนิดใหม่ mini) จอดข้างกันอีก 1 คัน
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "updated_at") VALUES
  ('mustang', 18.5, -6, 90, 4.7, 1.95, CURRENT_TIMESTAMP),
  ('mini', 20.5, -6, 90, 3.85, 1.75, CURRENT_TIMESTAMP);

-- ที่ดินระหว่างอาคาร 115 กับลานจอดรถด้านเหนือ: ของจริงเป็นที่รกร้าง พงหญ้าสูงและไม้พุ่ม ไม่ใช่สนามหญ้า (ชนิดใหม่ wild)
UPDATE "campus_props" SET "type" = 'wild', "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 32 AND "type" = 'lawn';
