-- ขนาดจริงที่ผู้ใช้วัดจาก Google Maps (2569-10-13): อาคาร 115 ตัวตึกยาว 28 ม. (หน้าไปหลัง) กว้าง 19 ม. (ด้านติดซอย) แปลงรวมทางเดินรอบตึก 40 × 24 ม. · บ้าน 123 ลึก 19 ม. หน้ากว้าง 17 ม.
-- building_w = ตามแนวตะวันออก-ตะวันตก · building_h = เหนือ-ใต้ · ผังห้องเก็บเป็นสัดส่วน 0..1 ของแผ่นชั้น จึงยืดตามเอง ไม่ต้องแปลงข้อมูล · อาคาร 111 (47 × 21.25) ไม่แก้ เพราะต้องแปลงพิกัดห้องที่รอยต่อส่วนต่อเติม
UPDATE "sites" SET "building_w" = 28, "building_h" = 19 WHERE "code" = '115';
UPDATE "sites" SET "building_w" = 19, "building_h" = 17 WHERE "code" = '123';
-- รั้วและป้อมยามที่ใส่ไว้ด้วย migration ก่อนหน้า ย้ายไปขอบแปลงขนาดจริง (แถวที่ผู้ใช้ขยับหรือลบไปแล้วจะไม่ตรงเงื่อนไข จึงไม่ถูกแตะ)
UPDATE "campus_props" SET "x" = 0.5, "z" = 12, "w" = 38, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'fence' AND "x" = 5.5 AND "z" = 9 AND "w" = 28;
DELETE FROM "campus_props" WHERE "type" = 'fence' AND "x" = -14 AND "z" = 9 AND "w" = 6.5;
UPDATE "campus_props" SET "x" = -19, "z" = 0, "w" = 24, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'fence' AND "x" = -17.5 AND "z" = 0 AND "w" = 17.5;
UPDATE "campus_props" SET "x" = -2.5, "z" = -12, "w" = 33, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'fence' AND "x" = -15.5 AND "z" = -8.5 AND "w" = 4;
UPDATE "campus_props" SET "x" = 19.5, "z" = -14.5, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'guard' AND "x" = 18.5 AND "z" = -12.5;
-- ลานจอดติดส่วนต่อเติมของ 111: ผู้ใช้วัดได้ 380.49 ม² (เดิมกะไว้ 26 × 26) และขยับให้พ้นซอย
UPDATE "campus_props" SET "x" = 38, "z" = -64.5, "w" = 19.5, "d" = 19.5, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'parking' AND "x" = 38 AND "z" = -67.5 AND "w" = 26 AND "d" = 26;
