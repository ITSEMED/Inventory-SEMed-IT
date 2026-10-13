-- 115: ลานนั่งกินข้าวปรับเป็นสี่เหลี่ยม 5 x 5 ม. ใต้ระเบียงชั้น 2 (ผู้ใช้ยืนยัน 2569-10-14) โต๊ะอาหาร 2 ตัวที่วางไว้ให้ย้ายเข้าลานใหม่ (เฉพาะถ้ายังอยู่ตำแหน่งเดิม)
UPDATE "campus_props" SET "x" = 12, "z" = -7, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'f:dining' AND "x" = 10.5 AND "z" = -6.5;
UPDATE "campus_props" SET "x" = 15, "z" = -7.5, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'f:dining' AND "x" = 13 AND "z" = -6.5;
