-- ของวางรอบอาคาร 123 ตามรูปถ่ายของผู้ใช้ 2569-10-14 (ตำแหน่งกะจากรูป ผู้ใช้ขยับ/ลบเองได้จากโหมดแก้ไข):
--   รถกอล์ฟจอดด้านเหนือของทางรถใต้กันสาด · โต๊ะหินอ่อนพร้อมร่มสองชุดในซอกทางเดินด้านเหนือของสำนักงาน
--   กองเก้าอี้พลาสติกสองแถวและกล่องโฟมใต้โรงจอด · ต้นมะม่วงใหญ่มุมเหนือของกำแพงหน้าบ้าน
-- เพิ่มเฉพาะเมื่อยังไม่มีของชนิดนั้นในบริเวณอาคาร 123 (รันซ้ำได้โดยไม่ได้ของซ้ำ)
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "h", "locked", "updated_at")
SELECT v.type, v.x, v.z, v.rotation, v.w, v.d, v.h, false, CURRENT_TIMESTAMP
FROM (VALUES
  ('golfcart', -13.6, 42.6, 0, 2.9, 1.3, NULL::double precision),
  ('gardenset', -9.6, 40.1, 0, 1.6, 1.8, NULL),
  ('gardenset', -7.4, 40.1, 0, 1.6, 1.8, NULL),
  ('stools', -11.2, 50.8, 90, 2.0, 0.6, NULL),
  ('stools', -10.4, 51.0, 90, 2.0, 0.6, NULL),
  ('foambox', -7.4, 56.6, 0, 2.5, 0.7, NULL),
  ('tree', -15.9, 40.4, 0, 4.6, 4.6, 8.4)
) AS v(type, x, z, rotation, w, d, h)
WHERE NOT EXISTS (SELECT 1 FROM "campus_props" c WHERE c.type = v.type AND abs(c.x - v.x) < 1.5 AND abs(c.z - v.z) < 1.5);
