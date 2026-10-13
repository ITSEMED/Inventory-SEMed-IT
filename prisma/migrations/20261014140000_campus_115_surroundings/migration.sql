-- รอบอาคาร 115 ตามรูปถ่ายสถานที่จริงและ Street View ที่ผู้ใช้ส่ง (2569-10-14) — ทุกชิ้นเป็นของวางรอบแคมปัส ลบ ขยับ แก้ได้จากหน้าเว็บ

-- รั้วด้านใต้ (เดิมท่อนเดียวยาว 38 ม.): เว้นช่องหน้าประตูสแกนนิ้วข้างตึก มีประตูรั้วบานเล็ก และประตูสแตนเลสบานเลื่อนปิดลานด้านหลัง
UPDATE "campus_props" SET "x" = 12, "w" = 15, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 5 AND "type" = 'fence' AND "w" = 38;
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "h", "updated_at") VALUES
  ('fence', -12, 12, 0, 13, 0.2, NULL, CURRENT_TIMESTAMP),
  ('sgate', -2, 12, 0, 7, 0.3, NULL, CURRENT_TIMESTAMP),
  ('wicket', 4, 12, 0, 1.2, 1.2, NULL, CURRENT_TIMESTAMP),
  -- ประตูสแตนเลสหน้าลานริมซอย (พับเก็บอยู่ข้างศาลพระภูมิ)
  ('sgate', 21, 7, 90, 2, 0.3, NULL, CURRENT_TIMESTAMP),
  -- แนวพุ่มไม้สูงชิดผนังด้านใต้
  ('hedge', -4.5, 10, 0, 11, 1, 2.4, CURRENT_TIMESTAMP),
  -- หม้อแปลงบนเสาคู่: มุมตะวันออกเฉียงใต้ริมซอย และริมซอย 40 ด้านหลัง
  ('transformer', 20.5, 13.5, 0, 1.4, 2.8, NULL, CURRENT_TIMESTAMP),
  ('transformer', -29.5, 10, 0, 1.4, 2.8, NULL, CURRENT_TIMESTAMP),
  -- โรงเก็บของหลังเล็กหน้าประตูม้วนด้านหลัง
  ('block', -16.5, -0.5, 0, 2.5, 2, 2.3, CURRENT_TIMESTAMP),
  -- ตู้ 3 ใบบนพื้นกระเบื้องแดง-ดำใต้ชายคาด้านเหนือ
  ('f:steelcab', 13.5, -9.5, 180, 0.9, 0.45, 2.1, CURRENT_TIMESTAMP),
  ('f:steelcab', 12, -9.5, 180, 0.9, 0.45, 2.1, CURRENT_TIMESTAMP),
  ('f:steelcab', 10.5, -9.5, 180, 0.9, 0.45, 2.1, CURRENT_TIMESTAMP),
  -- โต๊ะอาหารใต้ชายคา (โซนพนักงานนั่งกินข้าว)
  ('f:dining', 10.5, -6.5, 0, 1.5, 1.6, NULL, CURRENT_TIMESTAMP),
  ('f:dining', 13, -6.5, 0, 1.5, 1.6, NULL, CURRENT_TIMESTAMP);

-- ทางลาด: จากข้างป้อมยามมาอยู่เชิงลานใต้ชายคา ถัดจากกระบะต้นไม้ (เฉพาะถ้ายังอยู่ตำแหน่งเดิม)
UPDATE "campus_props" SET "x" = 17.5, "z" = -7, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 40 AND "type" = 'ramp' AND "x" = 14.5 AND "z" = -11;
