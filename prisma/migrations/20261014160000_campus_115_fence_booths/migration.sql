-- รอบอาคาร 115 รอบสอง ตามรูปถ่ายที่ผู้ใช้ส่งเพิ่ม (2569-10-14) — ทุกชิ้นยังเป็นของวางรอบแคมปัส ลบ ขยับ แก้ได้จากหน้าเว็บ

-- รั้วรอบแปลง 115 เป็นรั้วตาข่ายเหล็กบนฐานปูนมีค้ำยันด้านใน (ชนิดใหม่ meshfence · ค้ำยันอยู่ด้าน +z ของชิ้น จึงหมุนท่อนด้านใต้ 180°)
UPDATE "campus_props" SET "type" = 'meshfence', "d" = 1.2, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'fence' AND "id" IN (7, 8);
UPDATE "campus_props" SET "type" = 'meshfence', "d" = 1.2, "rotation" = 180, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'fence' AND "z" = 12 AND "rotation" = 0 AND ("id" = 5 OR ("x" = -12 AND "w" = 13));

-- ตู้ขาว 3 ใบใต้ระเบียงด้านเหนือ: เป็นตู้ตรวจโควิดเคลื่อนที่ (ผู้ใช้ยืนยัน) ไม่ใช่ตู้เหล็กเก็บเอกสาร — เปลี่ยนชนิดและจัดระยะตามรูป
UPDATE "campus_props" SET "type" = 'covidbooth', "x" = 11.5, "w" = 1.5, "d" = 1, "h" = NULL, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'f:steelcab' AND "x" = 13.5 AND "z" = -9.5;
UPDATE "campus_props" SET "type" = 'covidbooth', "x" = 9.5, "w" = 1.5, "d" = 1, "h" = NULL, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'f:steelcab' AND "x" = 12 AND "z" = -9.5;
UPDATE "campus_props" SET "type" = 'covidbooth', "x" = 7.5, "w" = 1.5, "d" = 1, "h" = NULL, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'f:steelcab' AND "x" = 10.5 AND "z" = -9.5;

-- โรงเก็บของไม้สีน้ำตาลแดงมุมตะวันตกเฉียงเหนือ (ชนิดใหม่ woodshed)
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "updated_at") VALUES ('woodshed', -16.5, -10.5, 0, 4, 2, CURRENT_TIMESTAMP);
