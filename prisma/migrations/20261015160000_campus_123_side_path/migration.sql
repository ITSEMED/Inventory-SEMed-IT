-- ซอกทางเดินด้านเหนือของอาคาร 123 (ผู้ใช้สั่ง 2569-10-14 ตามรูปถ่าย): ทางเดินบล็อกตัวหนอนชิดผนังบ้าน และรั้วเหล็กโปร่งกั้นกับป่าผืนเหนือ 123 (ของวาง id 33 ขอบใต้ z = 38.5)
--   รั้ว z = 38.6 ยาวจากหลังกำแพงหน้าบ้าน (x −17.2) ถึงท้ายตัวบ้าน (x 2.0) · ทางเดินกว้าง 1 ม. z 40.5–41.5
--   โต๊ะหินพร้อมร่มสองชุด (migration 20261015150000) เลื่อนเข้าหารั้วให้พ้นทางเดิน — แก้เฉพาะแถวที่ยังอยู่ตำแหน่งเดิม
-- เพิ่มเฉพาะเมื่อยังไม่มีของชนิดนั้นตรงนั้น (รันซ้ำได้)
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "h", "locked", "updated_at")
SELECT v.type, v.x, v.z, 0, v.w, v.d, NULL, false, CURRENT_TIMESTAMP
FROM (VALUES
  ('fence', -7.6, 38.6, 19.2, 0.2),
  ('walkway', -7.6, 41.0, 19.2, 1.0)
) AS v(type, x, z, w, d)
WHERE NOT EXISTS (SELECT 1 FROM "campus_props" c WHERE c.type = v.type AND abs(c.x - v.x) < 1.5 AND abs(c.z - v.z) < 1.0);

UPDATE "campus_props" SET "z" = 39.6, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'gardenset' AND "z" = 40.1 AND "x" IN (-9.6, -7.4);
