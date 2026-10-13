-- รั้วตะแกรงรอบอาคาร 115 (ด้านใต้ ด้านหลัง) และป้อมยามหน้าตึก เป็นของวางรอบแคมปัส (campus_props) แทนที่วาดตายตัวในฉาก
-- ผู้ใช้สั่ง 2569-10-13: ของที่ใส่ให้ต้องลบหรือขยับเองได้จากหน้าเว็บ (/network/floorplan › ของวาง) · ตำแหน่งจากรูป Street View ที่ผู้ใช้ส่ง
-- พิกัดเป็นเมตรบนพื้นแคมปัส จุดกำเนิดคืออาคาร 115 (+x ตะวันออก +z ใต้) ปัดตาม CAMPUS_SNAP 0.5 · รถของผู้บริหารผู้ใช้วางเอง
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "updated_at") VALUES
  ('fence', 5.5, 9, 0, 28, 0.2, CURRENT_TIMESTAMP),
  ('fence', -14, 9, 0, 6.5, 0.2, CURRENT_TIMESTAMP),
  ('fence', -17.5, 0, 90, 17.5, 0.2, CURRENT_TIMESTAMP),
  ('fence', -15.5, -8.5, 0, 4, 0.2, CURRENT_TIMESTAMP),
  ('guard', 18.5, -12.5, 0, 2.8, 2.8, CURRENT_TIMESTAMP);
