-- เสาไฟส่องลานที่เคยวาดติดมากับลานจอดรถ (ทุก ~16 ม. ตามแนวกลางลาน) แยกออกมาเป็นของวางชนิดใหม่ parklamp ในหมวด "แสงไฟไฟฟ้า" ที่ลบ ขยับ นำไปวางที่อื่นได้ (ผู้ใช้สั่ง 2569-10-14) — ตำแหน่งเดิมทุกต้น (ลานจอด id 2 = 3 ต้น, id 12 หมุน 90° = 4 ต้น)
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "updated_at") VALUES
  ('parklamp', -19.5, -66, 0, 1.6, 0.5, CURRENT_TIMESTAMP),
  ('parklamp', -3.5, -66, 0, 1.6, 0.5, CURRENT_TIMESTAMP),
  ('parklamp', 12.5, -66, 0, 1.6, 0.5, CURRENT_TIMESTAMP),
  ('parklamp', 38, 66, 90, 1.6, 0.5, CURRENT_TIMESTAMP),
  ('parklamp', 38, 50, 90, 1.6, 0.5, CURRENT_TIMESTAMP),
  ('parklamp', 38, 34, 90, 1.6, 0.5, CURRENT_TIMESTAMP),
  ('parklamp', 38, 18, 90, 1.6, 0.5, CURRENT_TIMESTAMP);
