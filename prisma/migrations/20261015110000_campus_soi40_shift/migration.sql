-- ซอยรังสิต-นครนายก 40 เลื่อนเข้ามาหาอาคาร 115 อีก 11 ม. และกว้าง 7.5 ม. (กึ่งกลาง x −33.5 → −22.5 ขอบใน −18.75 · ผู้ใช้วัดทางเชื่อมระหว่างสองซอยได้ 40 ม.) ให้รั้วหลัง 115 ติดซอยตามของจริง (ผู้ใช้แจ้ง 2569-10-15) — ของวางริมซอย 40 เลื่อนหรือย่อตาม · แต่ละคำสั่งมีเงื่อนไขค่าเดิม ของที่ผู้ใช้ขยับเองแล้วไม่ถูกแตะ

-- ลานจอดรถด้านเหนือ: ขอบตะวันตกจาก −27.5 เป็น −18.5 (กว้าง 48 → 39) พร้อมรั้วด้านซอย 40 กำแพงสองแนว และเสาไฟต้นตะวันตก
UPDATE "campus_props" SET "x" = 1, "w" = 39, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 2 AND "type" = 'parking' AND "x" = -3.5 AND "w" = 48;
UPDATE "campus_props" SET "x" = -18.5, "updated_at" = CURRENT_TIMESTAMP WHERE "id" IN (27, 28) AND "type" = 'fence' AND "x" = -27.5;
UPDATE "campus_props" SET "x" = -17, "w" = 3, "updated_at" = CURRENT_TIMESTAMP WHERE "id" IN (17, 21) AND "type" = 'wall' AND "x" = -21.5 AND "w" = 12;
UPDATE "campus_props" SET "x" = -15.5, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'parklamp' AND "x" = -19.5 AND "z" = -66;

-- ที่รกร้างและสนามหญ้า: ขอบตะวันตกจาก −28 เป็น −18.5
UPDATE "campus_props" SET "x" = -2.25, "w" = 32.5, "updated_at" = CURRENT_TIMESTAMP WHERE "id" IN (32, 33) AND "x" = -7 AND "w" = 42;

-- รั้วหลัง 115 ชิดขอบซอย · หม้อแปลงบนเสาคู่ริมซอยหลังตึก
UPDATE "campus_props" SET "x" = -18.5, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 7 AND "x" = -19 AND "rotation" = 90;
UPDATE "campus_props" SET "x" = -16.25, "w" = 4.5, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 37 AND "type" = 'walkway' AND "x" = -16.5 AND "w" = 5;
UPDATE "campus_props" SET "x" = -17.6, "z" = 10.5, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'transformer' AND "x" = -29.5 AND "z" = 10;

-- ต้นไม้ที่อยู่ในแนวซอยใหม่หรือฝั่งตะวันตกของซอย
UPDATE "campus_props" SET "x" = "x" + 10, "updated_at" = CURRENT_TIMESTAMP WHERE "type" = 'tree' AND "x" <= -20 AND "id" BETWEEN 44 AND 62;
